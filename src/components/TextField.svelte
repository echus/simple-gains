<script lang="ts">
  import { endTyping } from '$lib/workouts/undo.svelte';

  // A text field that writes on every input. While it has focus it shows what was typed, not
  // what the database sends back: a write that lands after the next key press would otherwise
  // undo that key and move the caret.
  //
  // `multiline`: new lines allowed (notes). `wrap`: one line of text that wraps onto more
  // lines when it's long (a name) - Enter finishes it.
  interface Props {
    value: string;
    save: (value: string) => void;
    label: string;
    placeholder?: string;
    multiline?: boolean;
    wrap?: boolean;
    class?: string;
    autofocus?: boolean;
  }

  let {
    value,
    save,
    label,
    placeholder = '',
    multiline = false,
    wrap = false,
    class: className = '',
    autofocus = false,
  }: Props = $props();

  let draft = $state<string | null>(null);
  const shown = $derived(draft ?? value);

  function oninput(e: Event) {
    const field = e.currentTarget as HTMLInputElement | HTMLTextAreaElement;
    // A wrapping field is one line: a pasted line break becomes a space
    if (wrap && /\n/.test(field.value)) field.value = field.value.replace(/\s*\n\s*/g, ' ');
    draft = field.value;
    save(draft);
  }

  function onfocus() {
    endTyping(); // each visit to the field is one undo step
    draft = value;
  }

  function onblur() {
    draft = null;
  }

  function focusOnMount(node: HTMLElement) {
    if (autofocus) node.focus();
  }

  /**
   * Makes a text area as tall as its text, as the text, its width and the font change. CSS
   * field-sizing does this, but not yet in Firefox and Safari.
   */
  function fit(node: HTMLTextAreaElement, _text: string) {
    const resize = () => {
      node.style.height = 'auto';
      node.style.height = `${node.scrollHeight}px`;
    };
    const widths = new ResizeObserver(resize);
    widths.observe(node);
    // Text that wraps differently once the web font has come in
    document.fonts?.addEventListener('loadingdone', resize);
    document.fonts?.ready.then(resize);
    resize();
    node.addEventListener('input', resize);
    return {
      // After the new text is in the field: Svelte may run this before it sets the value
      update: () => requestAnimationFrame(resize),
      destroy: () => {
        widths.disconnect();
        document.fonts?.removeEventListener('loadingdone', resize);
      },
    };
  }
</script>

{#if multiline || wrap}
  <textarea
    class={className}
    aria-label={label}
    {placeholder}
    rows="1"
    value={shown}
    {oninput}
    {onfocus}
    {onblur}
    use:focusOnMount
    use:fit={shown}
    enterkeyhint={wrap ? 'done' : undefined}
    onkeydown={(e) => {
      if (wrap && e.key === 'Enter') {
        e.preventDefault();
        e.currentTarget.blur();
      }
    }}
  ></textarea>
{:else}
  <input
    class={className}
    aria-label={label}
    {placeholder}
    value={shown}
    {oninput}
    {onfocus}
    {onblur}
    use:focusOnMount
    enterkeyhint="done"
    onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
  />
{/if}

<style>
  input,
  textarea {
    width: 100%;
    border: none;
    background: none;
    caret-color: var(--accent);
    outline: none;
  }

  /* As tall as its text (see fit) */
  textarea {
    display: block;
    overflow: hidden;
    min-height: 1.5em;
    padding: 0;
    resize: none;
    line-height: 1.4;
  }

  input::placeholder,
  textarea::placeholder {
    color: var(--icon-quiet);
    opacity: 1;
  }
</style>
