<script setup lang="ts">
import { ref } from 'vue'
import { caption, useJournal } from '../journal'
import Sheet from '../components/Sheet.vue'
import { useStore } from '../store'
import { ask } from '../confirm'
import Shelf from '../components/Shelf.vue'
const j = useJournal(),
  s = useStore(),
  selected = ref<string[]>([]),
  opened = ref(false),
  busy = ref(false)
const records = ref(j.localEntries())
async function restore() {
  if (
    !selected.value.length ||
    !(await ask('选中记录的正文、照片和地点会上传到当前账号。原记录保留在本机。', '导入所选记录'))
  )
    return
  busy.value = true
  try {
    if (!(await j.importEntries(selected.value))) throw Error(j.error || '未完成导入，请稍后重试。')
    selected.value = []
    records.value = j.localEntries()
    opened.value = false
    s.say('已导入私密手帐')
  } catch (e) {
    s.writeError = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <Back to="/me" />
  <div v-if="j.unfinished.length" class="row flow">
    <b>接着写</b
    ><VButton
      class="soft"
      v-for="e in j.unfinished.slice(0, 3)"
      :key="e.id"
      @click="j.begin({}, undefined, '', e.id)"
      >{{ e.day }} {{ e.place }}</VButton
    >
  </div>
  <Shelf />
  <VButton v-if="records.length" class="line" @click="opened = true"
    >导入本账号的旧手帐 · {{ records.length }} 笔</VButton
  >
  <Sheet v-if="opened" title="导入本机记录" @close="!busy && (opened = false)">
    <div class="stack">
      <small
        >仅列出当前账号尚未同步的已保存记录。不覆盖已有条目，不导入演示用户、草稿或其他账号的数据。</small
      >
      <label class="row line" v-for="e in records" :key="e.id"
        ><VCheck v-model="selected" :value="e.id" /><small>{{ e.day }}</small
        ><span class="truncate">{{ caption(e) }}</span></label
      >
      <VButton class="primary" :disabled="!selected.length || busy" @click="restore">{{
        busy ? '正在导入…' : '导入选中记录'
      }}</VButton>
    </div>
  </Sheet>
</template>
