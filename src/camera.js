// Starts the video source: the rear camera, or a test video file.

// Test mode: ?video=test.mp4 plays a file from the site root.
function testVideoName() {
  const name = new URLSearchParams(location.search).get('video');
  // Plain file names only. No paths, no other sites.
  return name && /^[\w.-]+$/.test(name) ? name : null;
}

// Returns user text for a camera failure.
function cameraErrorText(err) {
  if (!window.isSecureContext) return 'Camera needs a secure link (https)';
  if (err && err.name === 'NotAllowedError') return 'Allow camera to start';
  if (err && err.name === 'NotFoundError') return 'No camera found. Use Photo.';
  if (err && err.name === 'NotReadableError') return 'Camera is busy. Close other apps.';
  return 'Camera did not start. Use Photo.';
}

// Resolves when frames are playing. Throws an Error with user text.
export async function startSource(video) {
  const name = testVideoName();
  try {
    if (name) {
      video.src = '/' + name;
      video.loop = true;
    } else {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('no camera api');
      }
      video.srcObject = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    }
    await video.play();
  } catch (err) {
    console.warn('video source failed', err);
    throw new Error(name ? 'Test video did not load' : cameraErrorText(err));
  }
}
