import type { ScreenplayDocument, ShootingDay } from './types';
import { deriveScenes, formatEighths } from './utils';

// Moving a strip is exclusive: one scene can belong to only one shooting day.
export function moveSceneToDay(days: ShootingDay[], sceneId: string, dayId: string | null, beforeId?: string) {
  return days.map(day => {
    const ids = day.sceneIds.filter(id => id !== sceneId);
    if (day.id === dayId) {
      const index = beforeId ? ids.indexOf(beforeId) : -1;
      ids.splice(index < 0 ? ids.length : index, 0, sceneId);
    }
    return { ...day, sceneIds: ids };
  });
}

export function callSheetRows(doc: ScreenplayDocument, day: ShootingDay) {
  const scenes = deriveScenes(doc);
  return day.sceneIds.flatMap(id => {
    const scene = scenes.find(item => item.id === id);
    return scene ? [[scene.number, scene.heading.text, formatEighths(scene.eighths), scene.characters.join(', ')]] : [];
  });
}

export async function exportCallSheet(doc: ScreenplayDocument, day: ShootingDay) {
  const { exportPDF } = await import('./utils');
  const rows: Array<Array<string | number>> = [
    ['Citación general', day.callTime, 'Fecha', day.date],
    ['Localización', day.location, 'Jornada', day.name],
    ['Notas', day.notes, '', ''],
    ['ESCENA', 'ENCABEZADO', 'PÁGINAS', 'REPARTO'],
    ...callSheetRows(doc, day),
  ];
  await exportPDF(`citacion-${day.name.replace(/\s+/g, '-').toLowerCase()}.pdf`, `${doc.title} · Hoja de citación`, ['Concepto / escena', 'Información', 'Páginas / fecha', 'Reparto'], rows, `${day.name} · ${day.date} · Citación ${day.callTime}`);
}

export async function exportStoryboard(doc: ScreenplayDocument, perPage: 2 | 4 | 6) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const scenes = deriveScenes(doc);
  const columns = perPage === 2 ? 1 : 2;
  const rows = perPage / columns;
  const width = (180 - (columns - 1) * 8) / columns;
  const slotHeight = 252 / rows;
  for (const [index, shot] of doc.shots.entries()) {
    const local = index % perPage;
    if (index > 0 && local === 0) pdf.addPage();
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.text(`${doc.title} · STORYBOARD`, 15, 13);
    const x = 15 + (local % columns) * (width + 8);
    const y = 24 + Math.floor(local / columns) * slotHeight;
    const imageHeight = Math.min(width * 9 / 16, slotHeight - 30);
    const panel = doc.storyboards[shot.id];
    pdf.setDrawColor(150);
    pdf.rect(x, y, width, imageHeight);
    if (panel?.image) {
      try {
        const response = await fetch(panel.image);
        const blob = await response.blob();
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        pdf.addImage(data, 'PNG', x, y, width, imageHeight);
      } catch { pdf.text('Imagen no disponible', x + 2, y + 6); }
    }
    const scene = scenes.find(item => item.id === shot.sceneId);
    pdf.setFontSize(9);
    pdf.text(`ESC. ${scene?.number || '—'} · PLANO ${shot.number} · ${shot.size}`, x, y + imageHeight + 5);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    const caption = pdf.splitTextToSize(panel?.caption || shot.description, width) as string[];
    pdf.text(caption.slice(0, Math.max(2, Math.floor((slotHeight - imageHeight - 12) / 4))), x, y + imageHeight + 10);
  }
  pdf.save(`${doc.title.toLowerCase().replace(/\s+/g, '-')}-storyboard-${perPage}.pdf`);
}