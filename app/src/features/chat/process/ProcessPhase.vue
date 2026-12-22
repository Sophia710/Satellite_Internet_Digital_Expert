<template>
  <li class="pw-phase" :class="[`is-${phase.state}`, { 'is-open': open }]">
    <span class="pw-phase__ico" aria-hidden="true">
      <svg v-if="phase.state === 'done'" width="14" height="14" viewBox="0 0 16 16" fill="none">
        <path d="M3 8.5l3.2 3L13 4.5" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span v-else-if="phase.state === 'running'" class="pw-ico-spin"></span>
      <span v-else-if="phase.state === 'pending'" class="pw-ico-wait"></span>
      <svg v-else-if="phase.state === 'stopped'" width="15" height="15" viewBox="0 0 16 16" fill="none">
        <path d="M8 3l5.5 9.5h-11L8 3z" stroke="currentColor" stroke-width="1.5"
          stroke-linejoin="round" />
        <path d="M8 7v2.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        <circle cx="8" cy="11.4" r=".9" fill="currentColor" />
      </svg>
      <svg v-else-if="phase.state === 'waiting'" width="15" height="15" viewBox="0 0 16 16" fill="none">
        <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-width="1.5" />
        <path d="M6.3 6.2c.2-1 1-1.6 1.9-1.6 1.1 0 1.8.7 1.8 1.6 0 .8-.4 1.2-1.1 1.7-.6.4-.8.8-.8 1.4"
          stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        <circle cx="8.1" cy="11.4" r=".8" fill="currentColor" />
      </svg>
      <svg v-else-if="phase.state === 'error'" width="15" height="15" viewBox="0 0 16 16" fill="none">
        <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-width="1.5" />
        <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" stroke="currentColor" stroke-width="1.5"
          stroke-linecap="round" />
      </svg>
    </span>

    <button type="button" class="pw-phase__head" @click="toggle">
      <span class="pw-phase__main">
        <span class="pw-phase__title">
          {{ phase.title }}
          <span v-if="phase.tool" class="pw-phase__tool-tag">{{ phase.tool }}</span>
        </span>
        <span class="pw-phase__sub">{{ phase.state === 'done' && phase.doneSub ? phase.doneSub : phase.sub }}</span>
      </span>
      <span class="pw-phase__dur">{{ phase.dur }}</span>
      <svg class="pw-phase__chev" width="14" height="14" viewBox="0 0 16 16" fill="none">
        <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.6"
          stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>

    <div class="pw-phase__body">
      <template v-for="(ev, idx) in phase.events" :key="ev.type + idx">
        <ProcessEvent v-if="ev.visible" :event="ev" @manual-toggle="pinByUser" />

        <WaitCard
          v-if="phase.waitAfter === idx && (waitCard || resolvedText)"
          :card="waitCard || phase.wait"
          :resolved-text="resolvedText"
          @submit="(payload) => $emit('submit-wait', payload)"
          @cancel="$emit('cancel-wait')"
        />
      </template>

      <div v-if="phase.state === 'error'" class="pw-error-box">
        {{ phase.errorText || '当前阶段执行失败，已完成的前置阶段不会重跑，可从本阶段重试。' }}
      </div>
      <button v-if="phase.state === 'error'" type="button" class="pw-inline-retry" @click="$emit('retry')">
        <svg viewBox="0 0 16 16" fill="none">
          <path d="M13.2 8a5.2 5.2 0 1 1-1.52-3.68M13.4 2.8V5h-2.2" stroke="currentColor"
            stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        重试当前阶段
      </button>
    </div>
  </li>
</template>

<script setup>
import { ref, watch } from 'vue';
import ProcessEvent from './ProcessEvent.vue';
import WaitCard from './WaitCard.vue';

const props = defineProps({
  phase: { type: Object, required: true },
  waitCard: { type: Object, default: null },
  resolvedText: { type: String, default: '' }
});

defineEmits(['retry', 'submit-wait', 'cancel-wait']);

const open = ref(false);
const pinnedByUser = ref(false);

watch(
  () => props.phase.state,
  (state) => {
    if (pinnedByUser.value) return;
    if (state === 'running' || state === 'waiting' || state === 'error') open.value = true;
    else if (state === 'done' || state === 'stopped') open.value = false;
  },
  { immediate: true }
);

function toggle() {
  open.value = !open.value;
  pinnedByUser.value = open.value;
}

// 用户在阶段内手动展开任一事件详情后，固定该阶段展开状态
function pinByUser() {
  pinnedByUser.value = true;
}
</script>
