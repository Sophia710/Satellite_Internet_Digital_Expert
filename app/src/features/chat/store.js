import { defineStore } from 'pinia';
import { demoData } from '../../services/mockApi';
import { useSessionStore } from '../session/store';
import { summarizeQuestionTitle } from './title';
import {
  createRuntimePhases,
  EVENT_DURATION,
  REVEAL_TIMELINE,
  STREAM_TIMING
} from './process/processScript';

/** 演示里唯一带有完整终态的会话 */
export const COMPLETED_CONVERSATION = 'c11';

/** 播放令牌：每次中止 / 重跑自增，使旧的异步播放循环失效 */
let playToken = 0;
/** 过程计时定时器（等待用户操作时暂停，不计入执行耗时） */
let elapsedTimer = null;
/** 结论分块揭示定时器 */
let revealTimers = [];
/** 等待用户卡片提交的 Promise resolve */
let waitResolver = null;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 逐字打印一段全文到事件的指定响应式字段（stream / streamResult）。
 * 播放令牌失效（停止 / 切换会话 / 重新播放）时立即停止，已输出片段保留在字段中。
 * @returns {Promise<boolean>} 是否完整打印；false 表示被中断
 */
async function streamTextOnEvent(ev, field, full, token, timing) {
  const text = String(full || '');
  if (!text) return true;
  const step = timing?.step ?? 1;
  const interval = timing?.interval ?? 20;
  let i = 0;
  while (i < text.length) {
    if (token !== playToken) return false;
    i = Math.min(text.length, i + step);
    ev[field] = text.slice(0, i);
    await delay(interval);
  }
  return token === playToken;
}

function freshProcess() {
  return {
    // idle | running | waiting | stopped | error | done
    status: 'idle',
    title: '执行过程',
    sub: '',
    elapsed: 0,
    // normal | collapsed | expanded
    size: 'normal',
    // 用户手动展开 / 上滑后固定，不被自动收敛
    manualPinned: false,
    waitPhaseKey: null,
    wait: null,
    stopText: '',
    phases: createRuntimePhases()
  };
}

export const useChatStore = defineStore('chat', {
  state: () => ({
    mode: 'welcome', // welcome | thread | empty
    conversationId: null,
    title: null,
    userText: '',
    process: freshProcess(),
    reveals: { md: false, code: false, cites: false, cards: false },
    generating: false,
    stoppedPhaseIndex: null
  }),

  getters: {
    showHeaderTitle: (s) => s.mode === 'thread' || (s.mode === 'welcome' && !!s.title),
    doneSteps: (s) => s.process.phases.filter((p) => p.state === 'done').length,
    processVisible: (s) => s.process.status !== 'idle'
  },

  actions: {
    /* ============ 播放资源管理 ============ */

    clearElapsed() {
      if (elapsedTimer) {
        clearInterval(elapsedTimer);
        elapsedTimer = null;
      }
    },

    startElapsed(reset = false) {
      this.clearElapsed();
      if (reset) this.process.elapsed = 0;
      elapsedTimer = setInterval(() => {
        this.process.elapsed += 1;
      }, 1000);
    },

    clearRevealTimers() {
      revealTimers.forEach((t) => clearTimeout(t));
      revealTimers = [];
    },

    /**
     * 中止一切播放资源。不改动 process 展示现场：
     * 切换会话后通常紧跟 resetTurn；用户主动停止由 stop() 补充停止态。
     */
    teardownPlayback(markSessionWaiting = true) {
      playToken += 1;
      this.clearElapsed();
      this.clearRevealTimers();
      if (waitResolver) {
        const resolve = waitResolver;
        waitResolver = null;
        resolve(null);
      }
      if (this.generating && this.conversationId && markSessionWaiting) {
        const session = useSessionStore();
        const unread = session.selectedId !== this.conversationId;
        session.setConversationStatus(this.conversationId, 'waiting', unread);
      }
      this.generating = false;
    },

    /** 兼容旧调用名：停止播放并释放定时器 */
    stopPlayback() {
      this.teardownPlayback(true);
    },

    resetTurn() {
      this.teardownPlayback(false);
      this.stoppedPhaseIndex = null;
      this.process = freshProcess();
      this.reveals = { md: false, code: false, cites: false, cards: false };
    },

    /* ============ 会话切换 ============ */

    /** 欢迎态：无会话，或打开一个还没演示内容的会话 */
    showWelcome(title = null, conversationId = null) {
      this.stopPlayback();
      this.mode = 'welcome';
      this.title = title;
      this.conversationId = conversationId;
      this.userText = '';
      this.resetTurn();
    },

    showEmpty() {
      this.stopPlayback();
      this.mode = 'empty';
      this.title = null;
      this.conversationId = null;
      this.userText = '';
      this.resetTurn();
    },

    openConversation(id) {
      const session = useSessionStore();
      session.markStatusSeen(id);
      const found = session.findConversation(id);
      const title = found ? found.conv.title : '新会话';
      if (id === COMPLETED_CONVERSATION) {
        this.teardownPlayback(false);
        this.mode = 'thread';
        this.conversationId = id;
        this.title = title;
        this.userText = demoData.defaultQuestion;
        this.stoppedPhaseIndex = null;
        this.process = this.buildCompletedProcess();
        this.reveals = { md: true, code: true, cites: true, cards: true };
        this.generating = false;
      } else {
        this.showWelcome(title, id);
      }
    },

    /** 构造一个全部完成、默认折叠的历史过程 */
    buildCompletedProcess() {
      const process = freshProcess();
      process.status = 'done';
      process.size = 'collapsed';
      process.elapsed = 41;
      process.phases.forEach((phase) => {
        phase.visible = true;
        phase.state = 'done';
        if (phase.wait && phase.wait.resolveText) {
          phase.waitResultText = phase.wait.resolveText({ caliber: 'rtt' });
        }
        phase.events.forEach((ev) => {
          ev.visible = true;
          ev.state = 'done';
          ev.stream = ev.type === 'think' ? ev.text || '' : ev.detail?.content || '';
          ev.streamResult = ev.result?.content || '';
          ev.streamingPart = null;
        });
      });
      return process;
    },

    /* ============ 发送与播放 ============ */

    /** 发送：没有会话时新建一个，返回会话 id 供路由跳转 */
    send(text) {
      const session = useSessionStore();
      const value = String(text || '').trim();
      if (!value) return this.conversationId;

      let id = this.conversationId;
      if (!id) {
        id = session.createConversation(null);
      }
      const conv = session.findConversation(id)?.conv;
      if (conv && (!conv.title || conv.title === '新会话')) {
        session.renameConversation(id, summarizeQuestionTitle(value));
      }
      this.conversationId = id;
      this.title = (session.findConversation(id)?.conv.title) || '新会话';
      this.userText = value;
      this.mode = 'thread';
      this.startRun();
      return id;
    },

    regenerate() {
      if (!this.userText) return;
      this.mode = 'thread';
      this.startRun();
    },

    /** 从头开始一次过程播放 */
    startRun() {
      this.teardownPlayback(false);
      this.stoppedPhaseIndex = null;
      this.process = freshProcess();
      this.reveals = { md: false, code: false, cites: false, cards: false };
      this.generating = true;
      const session = useSessionStore();
      if (this.conversationId) {
        session.setConversationStatus(this.conversationId, 'running', false);
      }
      this.runProcess(0);
    },

    /** 从指定阶段开始播放（停止后继续 / 失败重试当前阶段） */
    async runProcess(startIndex = 0) {
      const token = ++playToken;
      const process = this.process;
      const phases = process.phases;

      // 重置起始阶段及其后阶段；起始阶段保留已确认的等待结果，避免重复询问
      for (let j = startIndex; j < phases.length; j += 1) {
        const phase = phases[j];
        // 仅起始阶段占位，其余阶段到达时再显示，避免一次性铺开后续阶段
        phase.visible = j === startIndex;
        phase.state = 'pending';
        if (j > startIndex) phase.waitResultText = '';
        phase.events.forEach((ev) => {
          ev.visible = false;
          ev.state = 'pending';
          ev.stream = '';
          ev.streamResult = '';
          ev.streamingPart = null;
        });
      }

      process.status = 'running';
      process.stopText = '';
      process.wait = null;
      process.waitPhaseKey = null;
      process.size = process.manualPinned ? process.size : 'normal';
      this.startElapsed(false);

      for (let i = startIndex; i < phases.length; i += 1) {
        if (token !== playToken) return;
        const phase = phases[i];
        phase.visible = true;
        phase.state = 'running';
        process.status = 'running';
        process.sub = phase.sub;

        for (let e = 0; e < phase.events.length; e += 1) {
          if (token !== playToken) return;
          const ev = phase.events[e];
          ev.visible = true;
          ev.state = 'running';

          const isThink = ev.type === 'think';
          const mainFull = isThink ? ev.text || '' : ev.detail?.content || '';

          if (isThink) {
            // 思考正文逐字流出，完成后短暂停留再折叠
            if (mainFull) {
              ev.streamingPart = 'main';
              const finished = await streamTextOnEvent(
                ev,
                'stream',
                mainFull,
                token,
                STREAM_TIMING.think
              );
              ev.streamingPart = null;
              if (!finished || token !== playToken) return;
              await delay(STREAM_TIMING.think.holdAfter);
            } else {
              await delay(EVENT_DURATION.think);
              if (token !== playToken) return;
            }
          } else {
            // 工具调用内容逐字打印（脚本 / 参数 / 键值），并保证最短“调用中”时长
            if (mainFull) {
              ev.streamingPart = 'main';
              const [finished] = await Promise.all([
                streamTextOnEvent(ev, 'stream', mainFull, token, STREAM_TIMING.toolMain),
                delay(STREAM_TIMING.toolMain.minDuration)
              ]);
              ev.streamingPart = null;
              if (!finished || token !== playToken) return;
            } else {
              await delay(STREAM_TIMING.toolFallback);
              if (token !== playToken) return;
            }

            // 工具返回结果作为第二段流式输出
            if (ev.result?.content) {
              ev.streamingPart = 'result';
              const resultFinished = await streamTextOnEvent(
                ev,
                'streamResult',
                ev.result.content,
                token,
                STREAM_TIMING.toolResult
              );
              ev.streamingPart = null;
              if (!resultFinished || token !== playToken) return;
            }
            await delay(STREAM_TIMING.toolResult.holdAfter);
          }

          if (token !== playToken) return;
          ev.state = 'done';

          // 等待用户操作：暂停计时与播放，提交后在原位置展示结果再继续
          if (phase.waitAfter === e && phase.wait && !phase.waitResultText) {
            this.clearElapsed();
            process.status = 'waiting';
            phase.state = 'waiting';
            process.waitPhaseKey = phase.key;
            process.wait = phase.wait;
            if (this.conversationId) {
              useSessionStore().setConversationStatus(this.conversationId, 'waiting', false);
            }

            const payload = await this.waitForUser();
            if (token !== playToken || payload === null || payload === undefined) return;

            phase.waitResultText =
              typeof phase.wait.resolveText === 'function'
                ? phase.wait.resolveText(payload)
                : '已确认，继续执行。';
            process.wait = null;
            process.waitPhaseKey = null;
            process.status = 'running';
            phase.state = 'running';
            if (this.conversationId) {
              useSessionStore().setConversationStatus(this.conversationId, 'running', false);
            }
            await delay(700);
            if (token !== playToken) return;
            this.startElapsed(false);
          }
        }

        phase.state = 'done';
      }

      if (token !== playToken) return;
      this.finishProcess();
    },

    waitForUser() {
      return new Promise((resolve) => {
        waitResolver = resolve;
      });
    },

    finishProcess() {
      this.clearElapsed();
      this.stoppedPhaseIndex = null;
      const process = this.process;
      process.status = 'done';
      process.title = '执行过程';
      process.sub = '';
      process.wait = null;
      process.waitPhaseKey = null;
      // 用户未手动展开 / 上滑固定时，结论开始后自动收敛为单行摘要
      if (!process.manualPinned) process.size = 'collapsed';

      this.generating = false;
      if (this.conversationId) {
        useSessionStore().setConversationStatus(this.conversationId, 'completed', false);
      }

      // 结论先出 Markdown，其余分块按演示节奏揭示
      this.reveals.md = true;
      this.clearRevealTimers();
      Object.entries(REVEAL_TIMELINE).forEach(([key, ms]) => {
        const timer = setTimeout(() => {
          if (playToken >= 0) this.reveals[key] = true;
        }, ms);
        revealTimers.push(timer);
      });
    },

    /** 用户主动停止：保留阶段、事件与已生成片段，可从当前阶段继续 */
    stop() {
      if (!this.generating && this.process.status !== 'waiting' && this.process.status !== 'running') {
        return;
      }
      const phases = this.process.phases;
      const activeIndex = phases.findIndex((p) =>
        ['running', 'waiting'].includes(p.state)
      );
      const doneCount = phases.filter((p) => p.state === 'done').length;

      this.teardownPlayback(true);

      if (activeIndex >= 0) {
        const phase = phases[activeIndex];
        phase.state = 'stopped';
        phase.events.forEach((ev) => {
          if (ev.state === 'running') {
            ev.state = 'pending';
            // 保留 ev.stream / streamResult 已输出片段，仅停止光标与打印状态
            ev.streamingPart = null;
          }
        });
        this.stoppedPhaseIndex = activeIndex;
      }

      const process = this.process;
      process.wait = null;
      process.waitPhaseKey = null;
      process.status = 'stopped';
      process.size = 'normal';
      process.stopText =
        doneCount > 0
          ? `已停止生成，已完成的 ${doneCount} 个阶段与中间结果保留，可从当前阶段继续。`
          : '已停止生成，当前阶段尚未完成，可从该阶段重新执行。';
    },

    resumeProcess() {
      if (this.stoppedPhaseIndex === null || this.stoppedPhaseIndex === undefined) return;
      const index = this.stoppedPhaseIndex;
      this.stoppedPhaseIndex = null;
      this.process.status = 'running';
      this.process.stopText = '';
      this.generating = true;
      if (this.conversationId) {
        useSessionStore().setConversationStatus(this.conversationId, 'running', false);
      }
      this.runProcess(index);
    },

    retryPhase(index) {
      const target =
        typeof index === 'number'
          ? index
          : this.process.phases.findIndex((p) => p.state === 'error');
      if (target < 0) return;
      this.stoppedPhaseIndex = target;
      this.resumeProcess();
    },

    /* ============ 等待卡片交互 ============ */

    submitWait(payload) {
      if (!waitResolver) return;
      const resolve = waitResolver;
      waitResolver = null;
      resolve(payload);
    },

    cancelWait() {
      // 危险确认等场景下用户选择拒绝：按停止处理并保留现场
      this.stop();
    },

    /* ============ 胶囊展开 / 收起 ============ */

    toggleCollapse() {
      const process = this.process;
      if (process.size === 'collapsed') {
        process.size = 'normal';
        process.manualPinned = true;
      } else {
        process.size = 'collapsed';
        process.manualPinned = false;
      }
    },

    /** 用户在过程区内主动上滑：固定展开，不被自动收敛 */
    pinOpen() {
      if (this.process.size === 'collapsed') this.process.size = 'normal';
      this.process.manualPinned = true;
    }
  }
});
