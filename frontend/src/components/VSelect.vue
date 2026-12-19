<script setup lang="ts">
import Select from 'primevue/select'
import { computed } from 'vue'
import { Check, ChevronDown } from 'lucide-vue-next'
import { usePopup } from '../controls'
type Value = string | number | null
const props = defineProps<{
  modelValue?: Value
  choices: readonly (string | { id: Value; name: string })[]
  ariaLabel: string
  editable?: boolean
  empty?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: Value]; change: [value: Value] }>()
const { control, host, position } = usePopup()
const options = computed(() =>
  props.choices.map((c) => (typeof c === 'string' ? { name: c, id: c } : c)),
)
const value = computed(() => (props.modelValue === undefined ? '' : props.modelValue))
const selected = computed(
  () => options.value.find((o) => o.id === value.value)?.name || props.empty || '请选择',
)
function choose(id: Value) {
  emit('update:modelValue', id)
  emit('change', id)
}
</script>
<template>
  <Select
    ref="control"
    class="vistaSelect"
    :editable="editable"
    :filter="!editable && options.length > 12"
    :reset-filter-on-hide="true"
    filter-placeholder="输入名称查找"
    empty-filter-message="没有匹配项"
    :model-value="value"
    :options="options"
    option-label="name"
    option-value="id"
    :aria-label="ariaLabel"
    :append-to="host || 'body'"
    :placeholder="selected"
    @show="position"
    @update:model-value="choose"
    scroll-height="min(320px, 48dvh)"
    overlay-class="vistaMenu"
  >
    <template #value>{{ selected }}</template>
    <template #dropdownicon><ChevronDown aria-hidden="true" /></template>
    <template #option="{ option }"
      ><span class="grow">{{ option.name }}</span
      ><Check v-if="option.id === value" aria-hidden="true"
    /></template>
  </Select>
</template>
