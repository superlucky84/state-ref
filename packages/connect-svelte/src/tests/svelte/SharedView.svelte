<script lang="ts">
  import { onMount } from 'svelte';
  import type { Readable } from 'svelte/store';

  /** Called while the component is set up, as a component's own code would. */
  export let read: () => Readable<unknown>;
  export let onReady: () => void = () => {};

  const value = read();
  onMount(() => onReady());
</script>

<i>{$value}</i>
