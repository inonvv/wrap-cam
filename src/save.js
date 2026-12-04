// Saves the picture on screen as a photo file.

function toJpeg(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no picture'))), 'image/jpeg', 0.92);
  });
}

// Phones: open the share sheet, where "Save Image" puts it in Photos.
// Computers: download the file.
// Returns "saved", "shared" or "cancelled".
export async function saveImage(canvas) {
  const blob = await toJpeg(canvas);
  const file = new File([blob], `wrap-cam-${Date.now()}.jpg`, { type: 'image/jpeg' });

  const onPhone = window.matchMedia('(pointer: coarse)').matches;
  if (onPhone && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (err) {
      // The user closed the share sheet.
      if (err.name === 'AbortError') return 'cancelled';
      console.warn('share failed, downloading', err);
    }
  }

  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  return 'saved';
}
