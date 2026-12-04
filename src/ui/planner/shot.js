// The car on the stage as a picture to keep: drawn large, on the stage's own backdrop.

export const SHOT_SIZE = { width: 1920, height: 1080 };

/** A copy of the freshly drawn canvas over the backdrop of `.stage`. Call it right after drawing. */
export function onBackdrop(drawn, garage) {
  const { width, height } = SHOT_SIZE;
  const picture = document.createElement('canvas');
  Object.assign(picture, SHOT_SIZE);
  const c = picture.getContext('2d');
  // An ellipse low in the middle, as CSS draws it to the farthest corner.
  const [x, y] = [width * 0.5, height * 0.62];
  const [rx, ry] = [Math.SQRT2 * x, Math.SQRT2 * y];
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const light = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, garage ? 'rgb(92 58 18)' : 'rgb(71 80 74)');
  light.addColorStop(0.68, garage ? 'rgb(13 10 7)' : 'rgb(14 17 15)');
  c.fillStyle = light;
  c.fillRect(-x / rx, -y / ry, width / rx, height / ry);
  c.restore();
  c.drawImage(drawn, 0, 0);
  return picture;
}
