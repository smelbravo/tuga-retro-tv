'use strict';

(() => {
  const identifierPattern = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$(?![\s\S])/;
  const archiveHost = 'https://archive.org';

  function isArchiveFile(file) {
    return typeof file === 'string' && !/[\\\u0000-\u001f\u007f\ud800-\udfff]/u.test(file)
      && /\.mp4$/i.test(file) && file.split('/').every((part) => part && part !== '.' && part !== '..');
  }

  function archiveId(item, file) {
    return typeof item === 'string' && identifierPattern.test(item) && isArchiveFile(file)
      ? `archive:${item}/${file}` : null;
  }

  function parseArchive(value) {
    try {
      const url = new URL(value.includes('://') ? value : `https://${value}`);
      if (!['http:', 'https:'].includes(url.protocol) || !['archive.org', 'www.archive.org'].includes(url.hostname)
        || url.username || url.password || url.port) return null;
      const [route, encodedItem, ...parts] = url.pathname.slice(1).replace(/\/$/, '').split('/');
      const item = decodeURIComponent(encodedItem ?? '');
      const file = parts.map((part) => decodeURIComponent(part)).join('/');
      if (!['details', 'embed', 'download'].includes(route) || !identifierPattern.test(item)
        || (file && !isArchiveFile(file))) return null;
      return { item, file };
    } catch {
      return null;
    }
  }

  function archiveMediaUrl(item, file) {
    return `${archiveHost}/download/${encodeURIComponent(item)}/${file.split('/').map(encodeURIComponent).join('/')}`;
  }

  function watchUrl(video) {
    return video.source === 'archive' ? `${archiveHost}/details/${encodeURIComponent(video.archiveItem)}`
      : `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`;
  }

  window.retroVideoSource = { archiveId, parseArchive, archiveMediaUrl, watchUrl };
})();
