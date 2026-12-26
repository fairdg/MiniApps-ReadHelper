<script setup>
import { ref, watch } from 'vue'
import { addAdmin, removeAdmin } from '../lib/api.js'
import { checkAdmin } from '../lib/devMode.js'

const props = defineProps({
  open: { type: Boolean, default: false },
  owner: { type: Boolean, default: false },
})

const admins = ref([])
const newAdminUsername = ref('')
const adminError = ref('')
const adminBusy = ref(false)

async function loadAdmins() {
  if (!props.owner) return
  const result = await checkAdmin()
  admins.value = result.admins ?? []
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    loadAdmins()
  },
)

async function submitAddAdmin() {
  const username = newAdminUsername.value.trim()
  if (!username) return

  adminBusy.value = true
  adminError.value = ''
  try {
    await addAdmin(username)
    newAdminUsername.value = ''
    await loadAdmins()
  } catch (err) {
    adminError.value = err.message
  } finally {
    adminBusy.value = false
  }
}

async function submitRemoveAdmin(adminEntry) {
  adminBusy.value = true
  adminError.value = ''
  try {
    await removeAdmin(adminEntry.telegram_id)
    admins.value = admins.value.filter((a) => a.telegram_id !== adminEntry.telegram_id)
  } catch (err) {
    adminError.value = err.message
  } finally {
    adminBusy.value = false
  }
}
</script>

<template>
  <template v-if="owner">
    <h3 class="section-title">Админы</h3>

    <ul v-if="admins.length" class="admin-list">
      <li v-for="a in admins" :key="a.telegram_id" class="admin-item">
        <span>@{{ a.username || a.telegram_id }}</span>
        <button class="remove-btn" :disabled="adminBusy" @click="submitRemoveAdmin(a)">
          Убрать
        </button>
      </li>
    </ul>
    <p v-else class="hint">Пока нет назначенных админов.</p>

    <form class="admin-form" @submit.prevent="submitAddAdmin">
      <input
        v-model="newAdminUsername"
        class="admin-input"
        type="text"
        placeholder="username без @"
      />
      <button class="add-btn" type="submit" :disabled="adminBusy || !newAdminUsername.trim()">
        Добавить
      </button>
    </form>
    <p class="hint">Добавить можно только того, кто уже хоть раз открывал это приложение.</p>
    <p v-if="adminError" class="error">{{ adminError }}</p>
  </template>
</template>

<style scoped src="./adminSection.css"></style>
