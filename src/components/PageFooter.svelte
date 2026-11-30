<script lang="ts">
  import Icon from './Icon.svelte';
  import * as ui from '$lib/ui/icons';

  // Small print under the page, as in Dumb Tasks: who made the app, where to send feedback, the
  // privacy page (which Google expects the homepage to link to), where to donate and which
  // version this is (to check a device has updated, without a click). On the tab bar's pages only

  const VERSION = `version ${__COMMIT__}${import.meta.env.DEV ? ' (dev)' : ''}`;
</script>

<footer>
  <span>simple gains is a product of procrastination by <a href="https://echus.co" target="_blank" rel="noopener">echus.co</a></span>
  <span class="links">
    <a href="mailto:contact@simplegains.app?subject=Simple%20Gains%20feedback"
      ><Icon svg={ui.feedback} size={11} />feedback</a
    >
    <a href="/privacy"><Icon svg={ui.privacy} size={11} />privacy</a>
    <a href="https://ko-fi.com/echus" target="_blank" rel="noopener" title="Like this app? Donate on Ko-fi"
      ><Icon svg={ui.heart} size={11} />ko-fi</a
    >
  </span>
  <span class="version">{VERSION}</span>
</footer>

<style>
  /* One faint line, centred, at the foot of the page above the tab bar. On a phone each part
     wraps as a whole, not word by word */
  footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px 16px;
    margin-top: auto;
    padding: 32px 0 16px;
    color: var(--muted);
    font-size: 0.8em;
    white-space: nowrap;
  }

  .links {
    display: flex;
    gap: 16px;
  }

  a {
    color: inherit;
  }

  /* Icon and name, with the underline only under the name */
  .links a {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  /* The icons a hint beside the names, so smaller and fainter */
  .links a :global(.glyph) {
    color: color-mix(in srgb, var(--muted) 55%, transparent);
  }

  a:hover {
    color: var(--text);
  }

  /* Only there to check a device has updated, so barely there */
  .version {
    color: color-mix(in srgb, var(--muted) 45%, transparent);
  }
</style>
