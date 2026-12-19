<script setup lang="ts">
import { answer, confirmation } from '../confirm'
import Sheet from './Sheet.vue'
</script>
<template>
  <Sheet v-if="confirmation" title="请确认" @close="answer(false)">
    <div class="stack vistaConfirm" role="alert">
      <p>{{ confirmation.text }}</p>
      <div class="row">
        <VButton class="outline grow" autofocus @click="answer(false)">取消</VButton>
        <VButton class="primary grow" data-confirm @click="answer(true)">{{
          confirmation.action
        }}</VButton>
      </div>
    </div>
  </Sheet>
</template>
