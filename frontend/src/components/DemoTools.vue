<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useStore } from '../store'
import { fmt } from '../clock'
const s = useStore(),
  router = useRouter()
async function scenario(t: string) {
  if (await s.reset(t))
    router.push(
      t === '08:59'
        ? '/trips/yunnan?item=' + s.db.trips[0].items[1].id
        : t
          ? '/places/lake'
          : '/discover',
    )
}
</script>
<template>
  <div class="stack demoSettings">
    <h2>切换演示角色</h2>
    <div class="row flow">
      <VButton
        v-for="u in s.db.users"
        :key="u.id"
        :class="u.id === s.me.id ? 'primary' : 'soft'"
        @click="s.switchAccount(u.id)"
      >
        {{ u.id.length === 1 ? u.id.toUpperCase() : '本机' }} · {{ u.name }}
      </VButton>
    </div>
    <small
      >{{ s.db.fixed ? '固定时钟' : '真实时钟' }} · {{ fmt(s.now, 'yyyy-MM-dd HH:mm') }} 北京时间</small
    >
    <div class="row flow">
      <VButton class="soft" @click="scenario('09:40')">雾岚湖 09:40</VButton
      ><VButton class="soft" @click="scenario('08:59')">列车 08:59</VButton>
      <VButton class="outline" @click="s.advance(1)">推进 1 分钟</VButton
      ><VButton class="outline" @click="s.advance(1500)">推进 25 小时</VButton
      ><VButton class="outline" @click="s.advance(0)">推进至下一次提醒</VButton
      ><VButton
        class="text"
        @click="
          () => {
            s.db.fixed = null
            s.check()
          }
        "
      >
        恢复真实时间
      </VButton>
    </div>
    <div class="row flow">
      <VButton class="danger" @click="scenario('')">重置数据</VButton
      ><label><VCheck binary v-model="s.failNext" />模拟下一次助手生成失败</label>
    </div>
    <small
      >载入固定场景会重置行程与公开内容，私人手帐保留。演示版仅在页面运行时检查提醒，关页后不能保证送达。</small
    >
  </div>
</template>
