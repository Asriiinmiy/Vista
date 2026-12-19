<script setup lang="ts">
import type { Component } from 'vue'
defineProps<{ title: string; detail?: string; icon?: Component; compact?: boolean }>()
</script>
<template>
  <div class="quietState" aria-live="polite" :class="{ compact }">
    <component v-if="icon" :is="icon" aria-hidden="true" />
    <svg v-else viewBox="0 0 186 72" fill="none" aria-hidden="true" class="horizon">
      <circle cx="121" cy="26" r="15" fill="#e9eff3" />
      <path d="M12 53 37 44 55 45 84 27 100 38 111 34 147 52Z" fill="#e2eef6" />
      <path d="M39 53 73 39 102 45 126 36 148 43 175 54Z" fill="#c9ddeb" />
      <g stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
        <path
          d="M8 54 36 43 47 44 58 40 81 24 88 31 93 32 105 41M22 55l37-12 13 1 13 5m-5 3 29-13 6 1 13-6 11 6 10 1 22 11M72 55h101M7 55h45m8 0h5m-26 6h33m35 0h12m9 0h10m-68 5h31"
        />
        <path d="M41 22q6-2 11 3 1-6 8-8m-29-5q4 0 7 3 1-4 5-5" />
      </g>
    </svg>
    <div>
      <p>{{ title }}</p>
      <small v-if="detail">{{ detail }}</small>
    </div>
    <div class="quietActions" v-if="$slots.default"><slot /></div>
  </div>
</template>
<style scoped>
.quietState {
  color: var(--dim);
  padding: 32px 14px 25px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 12px;
}
.quietState > svg {
  width: 32px;
  height: 32px;
  color: #507897;
  stroke-width: 1.45;
}
.quietState .horizon {
  width: 165px;
  height: auto;
}
.quietState p {
  font-size: 17px;
  letter-spacing: 0.035em;
  color: var(--ink);
}
.quietState small {
  display: block;
  margin-top: 5px;
}
.quietActions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 18px;
  flex-wrap: wrap;
}
.compact {
  flex-direction: row;
  text-align: left;
  padding: 0;
  justify-content: start;
  gap: 18px;
}
.compact .horizon {
  width: 104px;
}
.compact p {
  font-size: 16px;
}
.compact small {
  margin: 0;
}
@media (max-width: 860px) {
  .quietState {
    padding: 22px 6px 12px;
  }
  .compact {
    padding: 4px 0 0;
    gap: 13px;
  }
  .compact .horizon {
    width: 74px;
  }
  .compact p {
    font-size: 15px;
  }
}
</style>
