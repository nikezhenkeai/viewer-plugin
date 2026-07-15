<script setup lang="ts">
import { IconSearch } from '../../utils/icons'

withDefaults(
  defineProps<{
    modelValue?: string
    placeholder?: string
  }>(),
  { modelValue: '', placeholder: '搜索...' },
)

defineEmits<{
  'update:modelValue': [value: string]
}>()
</script>

<template>
  <div class="relative flex items-center">
    <IconSearch class="absolute left-2 text-text-subtle pointer-events-none" :size="13" />
    <input
      type="text"
      :value="modelValue"
      :placeholder="placeholder"
      class="w-full h-7 pl-7 pr-2 text-xs bg-[#242428] text-text-primary rounded-md
             border border-border hover:border-border-strong
             focus:border-accent focus:ring-1 focus:ring-accent/30 focus:outline-none
             placeholder:text-text-subtle transition-all duration-100"
      @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
  </div>
</template>
