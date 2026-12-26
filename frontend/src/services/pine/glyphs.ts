// Small marker shapes shared by plotshape and label.new.

export function paintGlyph(ctx: CanvasRenderingContext2D, style: string, cx: number, cy: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  switch (style) {
    case 'square': ctx.rect(cx - r, cy - r, 2 * r, 2 * r); ctx.fill(); break;
    case 'diamond': ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath(); ctx.fill(); break;
    case 'triangleup': ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy + r); ctx.lineTo(cx - r, cy + r); ctx.closePath(); ctx.fill(); break;
    case 'triangledown': ctx.moveTo(cx, cy + r); ctx.lineTo(cx + r, cy - r); ctx.lineTo(cx - r, cy - r); ctx.closePath(); ctx.fill(); break;
    case 'arrowup': {
      const s = r * 0.4;
      ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx + s, cy); ctx.lineTo(cx + s, cy + r);
      ctx.lineTo(cx - s, cy + r); ctx.lineTo(cx - s, cy); ctx.lineTo(cx - r, cy); ctx.closePath(); ctx.fill();
      break;
    }
    case 'arrowdown': {
      const s = r * 0.4;
      ctx.moveTo(cx, cy + r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx + s, cy); ctx.lineTo(cx + s, cy - r);
      ctx.lineTo(cx - s, cy - r); ctx.lineTo(cx - s, cy); ctx.lineTo(cx - r, cy); ctx.closePath(); ctx.fill();
      break;
    }
    case 'cross': ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke(); break;
    case 'xcross': ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy + r); ctx.moveTo(cx + r, cy - r); ctx.lineTo(cx - r, cy + r); ctx.stroke(); break;
    case 'flag':
      ctx.moveTo(cx - r, cy + r); ctx.lineTo(cx - r, cy - r); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r, cy - r); ctx.lineTo(cx + r, cy - r / 2); ctx.lineTo(cx - r, cy); ctx.closePath(); ctx.fill();
      break;
    default: ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
}
