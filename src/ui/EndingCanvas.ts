import type { EndingId } from '../gameplay/Endings';
import { reducedMotion } from './MotionPreference';

const tau = Math.PI * 2;
const phi = (1 + Math.sqrt(5)) / 2;

// Bounded procedural diorama. Animation never advances the simulation or samples its RNG.
export function endingCanvas(canvas: HTMLCanvasElement, id: EndingId) {
  const c = canvas.getContext('2d');
  if (!c) return () => {};
  canvas.width = 660;
  canvas.height = 640;
  const dawn = id === 'ending_ascend';
  const truth = id === 'ending_true_axiom';
  const bg = c.createRadialGradient(330, dawn ? 368 : 320, 0, 330, 320, 440);
  bg.addColorStop(0, dawn ? '#fff2b6' : truth ? '#ffd373' : '#b5f3ff');
  bg.addColorStop(.12, dawn ? '#fdac57' : truth ? '#a76a28' : '#3169bc');
  bg.addColorStop(.42, dawn ? '#914125' : truth ? '#361e1a' : '#222147');
  bg.addColorStop(1, '#090b14');
  let frame = 0;
  const fields = ['#d8f8ff', '#ffe8b4', '#f79952', '#ffcd71', '#a8d5df', '#d2b5ff'];
  const draw = (stamp: number) => {
    const t = stamp * .001;
    c.fillStyle = bg;
    c.fillRect(0, 0, 660, 640);
    if (dawn) {
      c.fillStyle = '#fff1b0';
      c.beginPath();
      c.arc(330, 350 + Math.sin(t * .4) * 5, 72, 0, tau);
      c.fill();
      for (let k = 0; k < 4; k++) {
        c.fillStyle = ['#873e28', '#4a2630', '#211927', '#0c1019'][k];
        c.beginPath();
        c.moveTo(0, 640);
        for (let x = 0; x <= 664; x += 4) {
          const y = 372 + k * 64 - Math.abs(x - 330) * .37;
          c.lineTo(x, y + Math.cos(x * .033 + k) * 23 + Math.sin(x * .11) * 6);
        }
        c.lineTo(664, 640);
        c.fill();
      }
      c.fillStyle = '#080912';
      for (const x of [201, 246]) c.fillRect(x, 292, 9, 228);
      c.fillRect(185, 305, 86, 10);
      c.fillRect(256, 306, 2, 56);
      c.strokeStyle = '#f7be77';
      c.strokeRect(249, 354, 15, 19);
      c.fillStyle = '#fff7b2';
      c.fillRect(253, 358, 7, 11);
      for (let i = 0; i < 64; i++) {
        const y = (i * 151 + t * (18 + i % 27)) % 640;
        c.fillStyle = i % 3 ? '#f2aa52aa' : '#fff7b2';
        c.fillRect(i * 97 % 660 + Math.sin(i + t) * 10, 640 - y, 3, 3 + i % 4);
      }
    } else {
      c.save();
      c.translate(330, 320);
      c.lineWidth = 2;
      if (truth) {
        for (let i = 0; i < 6; i++) {
          c.rotate(tau / 6);
          c.strokeStyle = fields[i];
          c.beginPath();
          for (let j = 0; j <= 140; j++) {
            const r = 2.2 * j, a = Math.log(j + 1) * Math.PI / (2 * Math.log(phi)) + t * .21;
            c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          c.stroke();
        }
      } else {
        for (let j = 0; j < 18; j++) {
          c.beginPath();
          c.strokeStyle = j % 3 === 0 ? '#f2ce82' : '#8fddff81';
          c.ellipse(0, 0, 90 + 11 * j, 32 + j * 4, t * .12 + j * .35, 0, tau);
          c.stroke();
        }
      }
      c.fillStyle = '#fff6df';
      c.beginPath();
      c.arc(0, 0, 14 + Math.sin(t * 2) * 3, 0, tau);
      c.fill();
      c.restore();
    }
    if (!reducedMotion()) frame = requestAnimationFrame(draw);
  };
  draw(0);
  return () => cancelAnimationFrame(frame);
}
