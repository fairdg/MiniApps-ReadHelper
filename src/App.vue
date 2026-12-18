<script setup>
import { ref, onMounted, watch } from 'vue'
import HomeScreen from './components/HomeScreen.vue'
import ReaderScreen from './components/ReaderScreen.vue'

const tg = window.Telegram?.WebApp
const backButton = tg?.BackButton

const screen = ref('home') // 'home' | 'reader'
const activeBook = ref(null)

function openBookReader(book) {
  activeBook.value = book
  screen.value = 'reader'
}

function goHome() {
  screen.value = 'home'
}

watch(screen, (value) => {
  if (value === 'reader') {
    backButton?.show()
  } else {
    backButton?.hide()
  }
})

onMounted(() => {
  tg?.ready()
  tg?.expand()
  backButton?.onClick(goHome)
})
</script>

<template>
  <HomeScreen v-if="screen === 'home'" @open-text="openBookReader" />
  <ReaderScreen v-else :book="activeBook" @back="goHome" />
</template>
