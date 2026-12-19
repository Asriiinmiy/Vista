<script setup lang="ts">
import { ref } from 'vue'
import { request } from '../api'
import { ask } from '../confirm'
const busy = ref(false),
  result = ref('')
async function inspect() {
  busy.value = true
  try {
    const { total, bytes } = await request<{ total: number; bytes: number }>('/me/media/unused')
    if (!total) {
      result.value = '没有可清理的照片。'
      return
    }
    if (
      !(await ask(
        '将永久删除 ' +
          total +
          ' 张未引用的上传照片，约 ' +
          (bytes / 1048576).toFixed(2) +
          ' MB。请先保存其他设备和窗口中正在编辑的内容。',
        '永久清理',
      ))
    )
      return
    const { removed } = await request<{ removed: number }>('/me/media/unused', 'DELETE')
    result.value = '已清理 ' + removed + ' 张未使用的照片。'
  } catch (e) {
    result.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <div class="prefRow row">
    <div class="grow">
      未使用的照片<small>仅检查上传超过 48 小时且无关联的照片。保留手帐、草稿、封面和已发布图片。</small>
    </div>
    <VButton :disabled="busy" class="outline" @click="inspect">检查</VButton>
  </div>
  <p v-if="result" role="status" class="meta">{{ result }}</p>
</template>
