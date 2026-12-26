<script setup>
import { ref, watch } from 'vue'
import { grantProByUsername, listProUsers, revokePro } from '../lib/api.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  owner: { type: Boolean, default: false },
})

const proUsers = ref([])
const newProUsername = ref('')
const proBusy = ref(false)
const proError = ref('')

async function loadProUsers() {
  if (!props.owner) return
  proError.value = ''
  try {
    const result = await listProUsers()
    proUsers.value = result.users ?? []
  } catch (err) {
    proError.value = err.message
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    loadProUsers()
  },
)

async function submitGrantPro() {
  const username = newProUsername.value.trim()
  if (!username) return

  proBusy.value = true
  proError.value = ''
  try {
    await grantProByUsername(username)
    newProUsername.value = ''
    await loadProUsers()
  } catch (err) {
    proError.value = err.message
  } finally {
    proBusy.value = false
  }
}

async function submitRevokePro(user) {
  proBusy.value = true
  proError.value = ''
  try {
    await revokePro(user.telegram_id)
    proUsers.value = proUsers.value.filter((entry) => entry.telegram_id !== user.telegram_id)
  } catch (err) {
    proError.value = err.message
  } finally {
    proBusy.value = false
  }
}
</script>

<template>
  <template v-if="owner">
    <h3 class="section-title">Подписки Pro</h3>

    <ul v-if="proUsers.length" class="admin-list">
      <li v-for="user in proUsers" :key="user.telegram_id" class="admin-item">
        <span>@{{ user.username || user.telegram_id }}</span>
        <button class="remove-btn" :disabled="proBusy" @click="submitRevokePro(user)">
          Убрать
        </button>
      </li>
    </ul>
    <p v-else class="hint">Пока нет вручную выданных Pro-подписок.</p>

    <form class="admin-form" @submit.prevent="submitGrantPro">
      <input
        v-model="newProUsername"
        class="admin-input"
        type="text"
        placeholder="username без @"
      />
      <button class="add-btn" type="submit" :disabled="proBusy || !newProUsername.trim()">
        Выдать Pro
      </button>
    </form>
    <p class="hint">
      Список не включает владельца с автоматическим Pro. Выдать подписку можно только тому, кто
      уже хоть раз открывал приложение.
    </p>
    <p v-if="proError" class="error">{{ proError }}</p>
  </template>
</template>

<style scoped src="./adminSection.css"></style>
