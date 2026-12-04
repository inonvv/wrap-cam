// Puts a still image on the photo canvas.

// Copies the current video frame. Returns false if there is no frame yet.
export function freezeFrame(video, canvas) {
  if (!video.videoWidth) return false;
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  return true;
}

// Loads a picked image file at full size.
export function loadFile(file, canvas) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      resolve();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('This photo did not open'));
    };
    img.src = url;
  });
}
