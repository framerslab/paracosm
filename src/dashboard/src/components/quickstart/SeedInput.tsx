export function readPromptFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = new URLSearchParams(window.location.search).get('prompt');
    return raw ? raw.trim().slice(0, 50_000) : '';
  } catch {
    return '';
  }
}
