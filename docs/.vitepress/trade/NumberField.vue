<script setup lang="ts">
const value = defineModel<string>({ required: true })
defineProps<{ field: string, label: string, unit: string, error?: string, hint?: string }>()
</script>

<template>
  <label class="trade-field">
    <span>{{ label }}</span>
    <span class="input-box" :class="{ invalid: error }">
      <input v-model="value" :name="field" :aria-label="label" :placeholder="hint"
        :aria-invalid="!!error" :aria-describedby="error ? 'error-' + field : undefined"
        inputmode="decimal" autocomplete="off" maxlength="28">
      <span>{{ unit }}</span>
    </span>
    <small v-if="error" class="error" :id="'error-' + field">{{ error }}</small>
  </label>
</template>
