<script setup>
useInstall()
const { updated, announce } = useUpdate()
onMounted(announce)
</script>

<template>
  <UApp>
    <NuxtPwaManifest />
    <p role="status" class="sr-only">{{ updated ? 'Neue Version geladen.' : '' }}</p>
    <NuxtPage />
  </UApp>
</template>
