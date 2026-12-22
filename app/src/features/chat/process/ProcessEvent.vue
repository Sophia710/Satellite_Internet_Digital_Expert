<template>
  <div class="pw-ev" :class="[`is-${event.state}`, { 'is-open': open }]">
    <button type="button" class="pw-ev__head" @click="toggle">
      <span class="pw-ev__ico" aria-hidden="true">
        <!-- 思考：星芒 -->
        <svg v-if="event.type === 'think'" width="14" height="14" viewBox="0 0 16 16" fill="none">
          <path d="M8 2.2l1.25 3.55L12.8 7 9.25 8.25 8 11.8 6.75 8.25 3.2 7l3.55-1.25L8 2.2z"
            stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" />
        </svg>
        <!-- 工具：终端 -->
        <svg v-else width="14" height="14" viewBox="0 0 16 16" fill="none">
          <rect x="2" y="3.2" width="12" height="9.6" rx="2" stroke="currentColor" stroke-width="1.35" />
          <path d="M5 6.6l1.7 1.4L5 9.4M8.4 9.6H11" stroke="currentColor" stroke-width="1.35"
            stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </span>

      <span v-if="event.type === 'tool' && event.name" class="pw-ev__name">{{ event.name }}</span>

      <span class="pw-ev__meta">{{ metaText }}</span>

      <span v-if="event.state === 'running'" class="pw-ev__state">
        {{ event.type === 'think' ? '思考中' : '调用中' }}
        <span class="pw-typing-dots" aria-hidden="true"><span></span><span></span><span></span></span>
      </span>
      <span v-else-if="event.state === 'error'" class="pw-ev__state is-error">调用失败</span>

      <svg v-if="hasDetail" class="pw-ev__chev" width="13" height="13" viewBox="0 0 16 16" fill="none">
        <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.6"
          stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>

    <div v-if="hasDetail" class="pw-ev__detail">
      <!-- 思考正文（流式输出） -->
      <p v-if="isThink && showMain" :class="{ 'pw-caret': mainCaret }">{{ mainText }}</p>

      <!-- 工具调用脚本 / 代码（流式输出） -->
      <div v-else-if="event.detail?.kind === 'code' && showMain" class="pw-codeblock">
        <div class="pw-codeblock__head">
          <span>{{ event.detail.lang || 'python' }}</span>
          <button type="button" class="pw-codeblock__copy" @click.stop="copy(mainFull)">
            {{ copied ? '已复制' : '复制' }}
          </button>
        </div>
        <pre :class="{ 'pw-caret': mainCaret }">{{ mainText }}</pre>
      </div>

      <!-- 工具调用参数 / 键值（流式输出） -->
      <div
        v-else-if="event.detail && showMain"
        class="pw-kv"
        :class="{ 'pw-caret': mainCaret }"
      >{{ mainText }}</div>

      <!-- 工具返回的第二段结果：主内容打印完后再出现并流式输出 -->
      <div
        v-if="showResult"
        class="pw-kv pw-kv--result"
        :class="{ 'pw-caret': resultCaret }"
      >{{ resultText }}</div>

      <div v-if="event.state === 'error' && event.error" class="pw-error-box">{{ event.error }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';

const props = defineProps({
  event: { type: Object, required: true }
});

const emit = defineEmits(['manual-toggle']);

const hasDetail = computed(
  () =>
    !!props.event.text ||
    !!props.event.detail ||
    !!props.event.result ||
    (props.event.state === 'error' && !!props.event.error)
);

const metaText = computed(() => {
  const ev = props.event;
  if (ev.state === 'running') return ev.runningMeta || '';
  if (ev.state === 'error') return ev.errorMeta || ev.doneMeta || ev.summary || '';
  // 思考条目没有工具名，折叠态用一句话摘要作为可点击标题
  if (ev.type === 'think') return ev.summary || ev.doneMeta || ev.meta || '';
  return ev.doneMeta || ev.meta || '';
});

const isThink = computed(() => props.event.type === 'think');

// 主内容原文：思考正文取 text，工具取 detail.content
const mainFull = computed(() => {
  const ev = props.event;
  if (isThink.value) return ev.text || ev.detail?.content || '';
  return ev.detail?.content || ev.text || '';
});

// 结果段原文
const resultFull = computed(() => props.event.result?.content || '');

// 主内容展示文本：播放中 / 停止保留片段时用流式切片，完成态用全文兜底
const mainText = computed(() => {
  const ev = props.event;
  if (ev.streamingPart === 'main' || ev.stream) return ev.stream;
  if (ev.state === 'done' || ev.state === 'error') return mainFull.value;
  return '';
});

const resultText = computed(() => {
  const ev = props.event;
  if (ev.streamingPart === 'result' || ev.streamResult) return ev.streamResult;
  if (ev.state === 'done') return resultFull.value;
  return '';
});

// 输出区是否已开始：避免空代码框 / 空结果框提前占位
const showMain = computed(
  () => !!mainFull.value && (!!mainText.value || props.event.streamingPart === 'main')
);
const showResult = computed(
  () =>
    !!resultFull.value &&
    (!!resultText.value ||
      props.event.streamingPart === 'result' ||
      props.event.state === 'done')
);

const mainCaret = computed(
  () => props.event.state === 'running' && props.event.streamingPart === 'main'
);
const resultCaret = computed(
  () => props.event.state === 'running' && props.event.streamingPart === 'result'
);

const open = ref(false);
const pinnedByUser = ref(false);
const copied = ref(false);
let copyTimer = null;

watch(
  () => props.event.state,
  (state) => {
    if (pinnedByUser.value) return;
    if (state === 'running') open.value = true;
    else if (state === 'done' || state === 'error') open.value = state === 'error';
  },
  { immediate: true }
);

function toggle() {
  open.value = !open.value;
  // 用户手动展开后保持，不被自动折叠；手动收起后恢复自动行为
  pinnedByUser.value = open.value;
  // 通知所属阶段：用户主动展开了内容，阶段完成时不要连带自动收起
  if (open.value) emit('manual-toggle', true);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    copied.value = true;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copied.value = false;
    }, 1400);
  } catch {
    copied.value = false;
  }
}
</script>
