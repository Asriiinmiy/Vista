<script setup lang="ts">
import InputText from 'primevue/inputtext'
defineProps<{ modelValue?: number | string }>()
const emit = defineEmits<{ 'update:modelValue': [value: number | ''] }>()
</script>
<template>
  <InputText
    unstyled
    type="number"
    class="vistaNumber"
    :model-value="modelValue == null ? '' : String(modelValue)"
    @update:model-value="emit('update:modelValue', $event ? Number($event) : '')"
  />
</template>
