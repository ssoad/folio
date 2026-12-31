// Notebook covers: drawn on the device from a few shapes, so they need no
// image files and stay sharp. Shown in the library and in the new notebook
// dialog.

const WIDTH = 480;
const HEIGHT = 679;

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

export interface NotebookCover {
  id: string;
  label: string;
  paint: Painter;
}

const fill = (ctx: CanvasRenderingContext2D, color: string) => {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
};
const circle = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number
) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
};

export const NOTEBOOK_COVERS: NotebookCover[] = [
  {
    id: "dusk",
    label: "Dusk",
    paint: (ctx, w, h) => {
      fill(ctx, "#27305c");
      // A low sun behind hills
      ctx.fillStyle = "#f2a878";
      circle(ctx, w * 0.62, h * 0.5, w * 0.2);
      ctx.fill();
      [
        ["#4a4f8c", 0.56, 0.05],
        ["#39407a", 0.67, 0.045],
        ["#1d2449", 0.8, 0.04],
      ].forEach(([color, base, swing], i) => {
        ctx.fillStyle = color as string;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 6) {
          const y =
            h * (base as number) +
            Math.sin((x / w) * Math.PI * (1.5 + i * 0.4) + i * 1.7) *
              h *
              (swing as number);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.fill();
      });
    },
  },
  {
    id: "arches",
    label: "Arches",
    paint: (ctx, w, h) => {
      fill(ctx, "#f3e7d8");
      ["#c8553d", "#e08e5f", "#efc08b", "#f3e7d8"].forEach((color, i) => {
        const r = w * (0.36 - i * 0.085);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.56, r, Math.PI, 0);
        ctx.lineTo(w * 0.5 + r, h);
        ctx.lineTo(w * 0.5 - r, h);
        ctx.fill();
      });
    },
  },
  {
    id: "fern",
    label: "Fern",
    paint: (ctx, w, h) => {
      fill(ctx, "#20453a");
      ctx.strokeStyle = "#8fbf9f";
      ctx.fillStyle = "#8fbf9f";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.88);
      ctx.quadraticCurveTo(w * 0.46, h * 0.5, w * 0.56, h * 0.14);
      ctx.stroke();
      for (let i = 0; i < 11; i++) {
        const t = i / 11;
        const y = h * (0.8 - t * 0.62);
        const x = w * (0.5 - Math.sin(t * Math.PI) * 0.025 + t * 0.05);
        const size = w * (0.25 - t * 0.17);
        [-1, 1].forEach((side) => {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(
            x + side * size * 0.5,
            y - size * 0.75,
            x + side * size,
            y - size * 0.42
          );
          ctx.quadraticCurveTo(x + side * size * 0.6, y - size * 0.05, x, y);
          ctx.fill();
        });
      }
    },
  },
  {
    id: "contour",
    label: "Contour",
    paint: (ctx, w, h) => {
      fill(ctx, "#e4e8f7");
      ctx.strokeStyle = "#4458c7";
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 17; i++) {
        const r = 14 + i * 27;
        ctx.beginPath();
        for (let a = 0; a <= 360; a += 4) {
          const angle = (a * Math.PI) / 180;
          const wobble =
            1 +
            0.12 * Math.sin(angle * 3 + i * 0.22) +
            0.07 * Math.sin(angle * 5 - i * 0.3);
          const x = w * 0.66 + Math.cos(angle) * r * wobble;
          const y = h * 0.36 + Math.sin(angle) * r * wobble * 1.1;
          if (a === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      }
    },
  },
  {
    id: "terrazzo",
    label: "Terrazzo",
    paint: (ctx, w, h) => {
      fill(ctx, "#f7f3ee");
      const colors = ["#e2725b", "#f0b95b", "#4a7c6f", "#27305c", "#d9b8a6"];
      // Seeded, so the cover is the same each time
      let seed = 7;
      const random = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      for (let i = 0; i < 95; i++) {
        const x = random() * w;
        const y = random() * h;
        const size = 9 + random() * 23;
        const sides = 4 + Math.floor(random() * 3);
        const turn = random() * Math.PI;
        ctx.fillStyle = colors[Math.floor(random() * colors.length)];
        ctx.beginPath();
        for (let s = 0; s < sides; s++) {
          const angle = turn + (s / sides) * Math.PI * 2;
          const reach = size * (0.6 + random() * 0.4);
          ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
        }
        ctx.fill();
      }
    },
  },
  {
    id: "tide",
    label: "Tide",
    paint: (ctx, w, h) => {
      fill(ctx, "#0f5c73");
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      const step = 46;
      for (let row = 0; row * step * 0.5 < h + step; row++) {
        for (let col = -1; col * step * 2 < w + step * 2; col++) {
          const x = col * step * 2 + (row % 2 ? step : 0);
          const y = row * step * 0.5;
          for (let ring = 0; ring < 3; ring++) {
            ctx.beginPath();
            ctx.arc(x, y + step, step - 2 - ring * 14, Math.PI, 0);
            ctx.fillStyle = ring === 0 ? "#0f5c73" : "transparent";
            ctx.fill();
            ctx.strokeStyle = ["#7fc4c9", "#4d9aa6", "#2f7d8e"][ring];
            ctx.stroke();
          }
        }
      }
    },
  },
  {
    id: "plum",
    label: "Plum",
    paint: (ctx, w, h) => {
      fill(ctx, "#5b2a4d");
      ctx.fillStyle = "#d9a441";
      ctx.fillRect(w * 0.78, 0, w * 0.045, h);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
      ctx.lineWidth = 3;
      ctx.strokeRect(w * 0.16, h * 0.17, w * 0.48, h * 0.17);
    },
  },
  {
    id: "kraft",
    label: "Kraft",
    paint: (ctx, w, h) => {
      fill(ctx, "#c9a47a");
      let seed = 11;
      const random = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = `rgba(${random() > 0.5 ? "90, 58, 28" : "255, 240, 214"}, ${(0.05 + random() * 0.12).toFixed(2)})`;
        ctx.fillRect(random() * w, random() * h, 2 + random() * 10, 1.4);
      }
      ctx.fillStyle = "#f6ecdc";
      ctx.fillRect(w * 0.2, h * 0.2, w * 0.6, h * 0.2);
      ctx.strokeStyle = "#8a6238";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(w * 0.225, h * 0.215, w * 0.55, h * 0.17);
    },
  },
];

const painted = new Map<string, string>();

/** The cover as an image (a data URL), or "" for one that doesn't exist */
export const coverImage = (id: string): string => {
  const known = painted.get(id);
  if (known) return known;
  const cover = NOTEBOOK_COVERS.find((item) => item.id === id);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!cover || !ctx) return "";
  cover.paint(ctx, WIDTH, HEIGHT);
  const url = canvas.toDataURL("image/jpeg", 0.88);
  painted.set(id, url);
  return url;
};
