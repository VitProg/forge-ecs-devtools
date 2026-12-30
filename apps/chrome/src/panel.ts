import { mountPanel } from './app';
const preview = new URL(location.href).searchParams.get('preview') === '1';
if (preview) {
    const { previewRequest } = await import('./preview');
    await mountPanel({ preview: true, request: previewRequest });
} else await mountPanel();
