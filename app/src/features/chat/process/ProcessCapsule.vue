<template>
  <div class="pw-proc">
    <div class="pw-cap" :data-state="process.status" :data-size="process.size">
      <div class="pw-cap__header" @click="onHeaderClick">
        <span class="pw-status-ico" aria-hidden="true">
          <svg v-if="process.status === 'done'" class="pw-ico-check" width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M3 8.5l3.2 3L13 4.5" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span v-else-if="process.status === 'running'" class="pw-ico-spin"></span>
          <svg v-else-if="process.status === 'waiting'" class="pw-ico-question" width="16" height="16" viewBox="0 0 16 16" fill="none">
            <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-width="1.5" />
            <path d="M6.3 6.2c.2-1 1-1.6 1.9-1.6 1.1 0 1.8.7 1.8 1.6 0 .8-.4 1.2-1.1 1.7-.6.4-.8.8-.8 1.4"
              stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            <circle cx="8.1" cy="11.4" r=".8" fill="currentColor" />
          </svg>
          <svg v-else-if="process.status === 'stopped'" class="pw-ico-warn" width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M8 3l5.5 9.5h-11L8 3z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
            <path d="M8 7v2.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
            <circle cx="8" cy="11.4" r=".9" fill="currentColor" />
          </svg>
          <svg v-else-if="process.status === 'error'" class="pw-ico-error" width="16" height="16" viewBox="0 0 16 16" fill="none">
            <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-width="1.5" />
            <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" stroke="currentColor" stroke-width="1.5"
              stroke-linecap="round" />
          </svg>
        </span>

        <span class="pw-cap__header-main">
          <span class="pw-cap__title">{{ process.title }}</span>
          <span v-if="process.sub" class="pw-cap__sub">{{ process.sub }}</span>
        </span>

        <span class="pw-cap__timer">{{ formatElapsed(process.elapsed) }}</span>

        <span class="pw-cap__actions">
          <button
            type="button"
            class="pw-cap__icon-btn"
            :title="process.size === 'collapsed' ? '展开过程' : '收起过程'"
            :aria-label="process.size === 'collapsed' ? '展开过程' : '收起过程'"
            :aria-expanded="process.size !== 'collapsed' ? 'true' : 'false'"
            @click.stop="$emit('toggle-collapse')"
          >
            <svg class="pw-cap__chev" width="13" height="13" viewBox="0 0 16 16" fill="none">
              <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.6"
                stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </span>
      </div>

      <div class="pw-cap__body-wrap">
        <div
          ref="bodyRef"
          class="pw-cap__body"
          :class="{ 'can-fade': canFade }"
          @scroll="onScroll"
        >
          <ol class="pw-phases">
            <ProcessPhase
              v-for="(phase, index) in process.phases"
              v-show="phase.visible"
              :key="phase.key"
              :phase="phase"
              :wait-card="process.waitPhaseKey === phase.key ? process.wait : null"
              :resolved-text="phase.waitResultText || ''"
              @retry="$emit('retry-phase', index)"
              @submit-wait="(payload) => $emit('submit-wait', payload)"
              @cancel-wait="$emit('cancel-wait')"
            />
          </ol>
        </div>

        <button
          type="button"
          class="pw-cap__to-bottom"
          :class="{ 'is-visible': showToBottom }"
          @click="scrollToBottom(true)"
        >
          回到底部
        </button>
      </div>
    </div>

    <div v-if="process.status === 'stopped'" class="pw-banner" role="status">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 3l5.5 9.5h-11L8 3z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
        <path d="M8 7v2.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        <circle cx="8" cy="11.4" r=".9" fill="currentColor" />
      </svg>
      <span>{{ process.stopText || '已停止生成，已完成的阶段与中间结果保留，可从当前阶段继续。' }}</span>
      <button type="button" @click="$emit('resume')">从当前阶段继续</button>
    </div>
  </div>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue';
import ProcessPhase from './ProcessPhase.vue';
import { formatElapsed } from './processScript';

const props = defineProps({
  process: { type: Object, required: true }
});

const emit = defineEmits([
  'toggle-collapse',
  'resume',
  'retry-phase',
  'submit-wait',
  'cancel-wait',
  'pin-open'
]);

const bodyRef = ref(null);
const stick = ref(true);
const showToBottom = ref(false);
const canFade = ref(false);

function updateFade() {
  const el = bodyRef.value;
  if (!el) return;
  const overflow = el.scrollHeight > el.clientHeight + 4;
  const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
  canFade.value = overflow && dist > 24;
}

function scrollToBottom(smooth = false) {
  const el = bodyRef.value;
  if (!el) return;
  el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  stick.value = true;
  showToBottom.value = false;
  nextTick(updateFade);
}

function onScroll() {
  const el = bodyRef.value;
  if (!el) return;
  const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
  const wasStick = stick.value;
  stick.value = dist < 48;
  showToBottom.value = !stick.value;
  // 用户主动上滑脱离底部后，固定展开状态，避免结论开始时被自动收起
  if (wasStick && !stick.value) emit('pin-open');
  updateFade();
}

function onHeaderClick() {
  if (props.process.size === 'collapsed') emit('toggle-collapse');
}

// 阶段 / 事件 / 计时变化时，若停留在底部则持续跟随
watch(
  () => [props.process.elapsed, props.process.phases, props.process.wait],
  () => {
    nextTick(() => {
      if (stick.value) scrollToBottom(false);
      updateFade();
    });
  },
  { deep: true, flush: 'post' }
);

// 等待用户操作时，把等待卡滚动到可视区域
watch(
  () => props.process.wait,
  (wait) => {
    if (!wait) return;
    nextTick(() => {
      const el = bodyRef.value;
      const card = el?.querySelector('.pw-wait');
      if (!el || !card) return;
      const cr = el.getBoundingClientRect();
      const wr = card.getBoundingClientRect();
      if (wr.top < cr.top + 4) el.scrollTop += wr.top - cr.top - 8;
      else if (wr.bottom > cr.bottom - 4) el.scrollTop += wr.bottom - cr.bottom + 8;
      updateFade();
    });
  },
  { flush: 'post' }
);
</script>
