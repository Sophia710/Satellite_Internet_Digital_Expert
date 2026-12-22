<template>
  <div class="pw-wait" :class="{ 'pw-wait--danger': card.danger }">
    <!-- 已提交：原地展示结果说明 -->
    <div v-if="resolvedText" class="pw-wait__result">
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M3 8.5l3.2 3L13 4.5" stroke="currentColor" stroke-width="1.8"
          stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span>{{ resolvedText }}</span>
    </div>

    <template v-else>
      <div v-if="card.question" class="pw-wait__q">{{ card.question }}</div>

      <div v-if="card.alert" class="pw-wf-alert">{{ card.alert }}</div>

      <!-- 快捷按钮单选：点击即提交 -->
      <div v-if="card.instant && instantField" class="pw-wait-opts">
        <button
          v-for="opt in instantField.options"
          :key="opt.value"
          type="button"
          class="pw-wait-opt"
          :class="{ 'pw-wait-opt--primary': opt.primary }"
          @click="submitInstant(instantField.key, opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>

      <!-- 通用字段表单 -->
      <template v-else>
        <div v-for="field in visibleFields" :key="field.key">
          <!-- 卡片式单选 / 多选 -->
          <div v-if="field.type === 'radio' || field.type === 'checkbox'" class="pw-wf-field">
            <label v-if="field.label" class="pw-wf-label">
              {{ field.label }}<span v-if="field.required" class="pw-wf-req">*</span>
            </label>
            <div class="pw-wf-checks">
              <label v-for="opt in field.options" :key="opt.value" class="pw-wf-check">
                <input
                  :type="field.type"
                  :name="`pw-${field.key}`"
                  :value="opt.value"
                  v-model="model[field.key]"
                  @change="clearError(field.key)"
                />
                <span class="pw-wf-check__main">
                  <span class="pw-wf-check__t">
                    {{ opt.label }}
                    <span v-if="opt.tag" class="pw-wf-tag">{{ opt.tag }}</span>
                  </span>
                  <span v-if="opt.desc" class="pw-wf-check__d">{{ opt.desc }}</span>
                </span>
                <span v-if="opt.meta" class="pw-pick-meta">{{ opt.meta }}</span>
              </label>
            </div>
            <span v-if="errors[field.key]" class="pw-wf-hint is-error">{{ errors[field.key] }}</span>
          </div>

          <!-- 多行文本 -->
          <div v-else-if="field.type === 'textarea'" class="pw-wf-field">
            <label class="pw-wf-label">
              {{ field.label }}<span v-if="field.required" class="pw-wf-req">*</span>
            </label>
            <textarea
              v-model="model[field.key]"
              class="pw-wf-textarea"
              :class="{ 'is-error': errors[field.key] }"
              :maxlength="field.maxLength || 500"
              :placeholder="field.placeholder"
              @input="clearError(field.key)"
            ></textarea>
            <span class="pw-wf-count">{{ (model[field.key] || '').length }} / {{ field.maxLength || 500 }}</span>
            <span v-if="errors[field.key]" class="pw-wf-hint is-error">{{ errors[field.key] }}</span>
          </div>

          <!-- 开关 -->
          <div v-else-if="field.type === 'switch'" class="pw-wf-switch-row">
            <span class="pw-wf-label" style="margin: 0">{{ field.label }}</span>
            <label class="pw-wf-switch">
              <input type="checkbox" v-model="model[field.key]" />
              <i></i>
            </label>
          </div>

          <!-- 文本 / 数值 / 日期 / 密码 -->
          <div
            v-else
            class="pw-wf-field"
            :style="field.span === 2 ? { gridColumn: '1 / -1' } : null"
          >
            <label v-if="field.label" class="pw-wf-label">
              {{ field.label }}<span v-if="field.required" class="pw-wf-req">*</span>
            </label>
            <select
              v-if="field.type === 'select'"
              v-model="model[field.key]"
              class="pw-wf-select"
              @change="clearError(field.key)"
            >
              <option v-for="opt in field.options" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </select>
            <input
              v-else
              v-model="model[field.key]"
              class="pw-wf-input"
              :class="{ 'is-error': errors[field.key] }"
              :type="inputType(field.type)"
              :placeholder="field.placeholder"
              @input="clearError(field.key)"
            />
            <span v-if="field.hint && !errors[field.key]" class="pw-wf-hint">{{ field.hint }}</span>
            <span v-if="errors[field.key]" class="pw-wf-hint is-error">{{ errors[field.key] }}</span>
          </div>
        </div>

        <!-- 危险操作的“不再询问” -->
        <label v-if="card.rememberKey" class="pw-wf-check" style="margin-bottom: 9px">
          <input type="checkbox" v-model="remember" />
          <span class="pw-wf-check__main">
            <span class="pw-wf-check__d">{{ card.rememberKey }}</span>
          </span>
        </label>

        <div class="pw-wf-footer">
          <span v-if="selectionCount" class="pw-wf-count">{{ selectionCount }}</span>
          <span v-if="card.footerHint" class="pw-wf-hint">{{ card.footerHint }}</span>
          <button
            v-if="card.cancelText"
            type="button"
            class="pw-wait-opt pw-wait-opt--ghost"
            @click="$emit('cancel')"
          >
            {{ card.cancelText }}
          </button>
          <button
            type="button"
            class="pw-wait-opt"
            :class="card.danger ? 'pw-wait-opt--danger' : 'pw-wait-opt--primary'"
            @click="submit"
          >
            {{ card.submitText || '确认并继续' }}
          </button>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup>
import { computed, reactive } from 'vue';

const props = defineProps({
  card: { type: Object, required: true },
  resolvedText: { type: String, default: '' }
});
const emit = defineEmits(['submit', 'cancel']);

function initValue(field) {
  if (field.default !== undefined) return field.default;
  if (field.type === 'checkbox') return [];
  if (field.type === 'switch') return false;
  return '';
}

const model = reactive({});
(props.card.fields || []).forEach((f) => {
  model[f.key] = initValue(f);
});
const remember = reactive({ value: false });
const errors = reactive({});

const visibleFields = computed(() =>
  (props.card.fields || []).filter((f) => !f.visibleWhen || f.visibleWhen(model))
);

const instantField = computed(() =>
  props.card.instant ? (props.card.fields || []).find((f) => f.type === 'radio') : null
);

const selectionCount = computed(() => {
  const multi = visibleFields.value.find((f) => f.type === 'checkbox');
  if (!multi || !Array.isArray(model[multi.key])) return '';
  return `已选 ${model[multi.key].length} 项`;
});

function inputType(type) {
  if (type === 'number') return 'number';
  if (type === 'password') return 'password';
  if (type === 'date') return 'text'; // 演示稿使用文本日期，避免原生控件样式差异
  return 'text';
}

function clearError(key) {
  if (errors[key]) delete errors[key];
}

function validate() {
  Object.keys(errors).forEach((k) => delete errors[k]);
  let ok = true;
  visibleFields.value.forEach((field) => {
    if (!field.required) return;
    const value = model[field.key];
    const empty =
      value === '' || value === null || value === undefined ||
      (Array.isArray(value) && value.length === 0);
    if (empty) {
      errors[field.key] = field.requiredMessage || '该项为必填，请补充后再继续。';
      ok = false;
    }
  });
  return ok;
}

function submit() {
  if (!validate()) return;
  const payload = { ...model };
  if (props.card.rememberKey) payload.remember = remember.value;
  emit('submit', payload);
}

function submitInstant(key, value) {
  emit('submit', { [key]: value });
}
</script>
