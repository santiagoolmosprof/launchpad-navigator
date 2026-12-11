import type {LucideIcon} from 'lucide-react'
import {Activity,ArrowDown,ArrowUp,Box,Brush,Contrast,Copy,Crop,Eraser,Feather,FileArchive,FileDown,FileImage,FilePlus2,FlipHorizontal2,FolderInput,FolderOpen,FolderOutput,FolderPlus,Grid3x3,Group,History,ImageDown,Keyboard,Layers,Layers2,LayoutGrid,Maximize,Monitor,Moon,Mountain,Mouse,Move,PaintBucket,Palette,PanelLeft,PanelRight,Paperclip,PenLine,Pencil,Plus,RefreshCcw,RotateCcw,RotateCw,Save,Scaling,Scan,ScanSearch,SlidersHorizontal,SquareDashed,SquareDashedMousePointer,SquareX,Sun,Trash2,Type,Undo2,Redo2,Waves,X,ZoomIn,Eye,Image,Filter,AppWindow,CircleHelp} from 'lucide-react'

/** Icono de cada categoría del menú (claves en inglés: el traductor actúa sobre el texto visible). */
export const MENU_CATEGORY_ICONS:Record<string,LucideIcon>={File:FileImage,Edit:Pencil,Image,Layer:Layers2,Type,Select:SquareDashed,Filter,View:Eye,Window:AppWindow,Help:CircleHelp}

/** Icono de cada orden del menú; las que no aparecen se muestran sin icono. */
export const MENU_ICONS:Record<string,LucideIcon>={
  'My paintings':LayoutGrid,'New document…':FilePlus2,'Open file…':FolderOpen,'Recent local documents…':History,'Open Alpine sample':Mountain,
  'Duplicate document':Copy,'Save on this device':Save,'Save as GOYA file…':FileDown,'Export OpenRaster (.ora)…':FileArchive,'Export image…':ImageDown,'Close document':X,
  'Undo':Undo2,'Redo':Redo2,'Free transform…':Scaling,'Transform on canvas':Move,'Perspective on canvas':Box,'Mesh warp on canvas':Grid3x3,'Liquify on canvas':Waves,
  'Fill with foreground':PaintBucket,'Clear pixels':Eraser,
  'Perspective crop on canvas':Crop,'Crop to rectangular selection':Crop,'Flatten visible to new document':Layers,
  'Add raster layer':Plus,'Add layer group':FolderPlus,'Group selected layer':Group,'Move layer out of group':FolderOutput,'Move into group…':FolderInput,
  'Edit adjustment layer…':SlidersHorizontal,'Duplicate layer':Copy,'Add layer mask':SquareDashed,'Toggle clipping mask':Paperclip,'Move layer up':ArrowUp,'Move layer down':ArrowDown,'Delete layer':Trash2,
  'Editable text · planned':Type,
  'Select all':SquareDashedMousePointer,'Feather selection…':Feather,'Invert selection':Contrast,'Deselect':SquareX,'Reselect':RotateCcw,
  'Add adjustment layer…':SlidersHorizontal,
  'Perspective guide…':Grid3x3,'Fit canvas':Scan,'Zoom to selection':ZoomIn,'Actual pixels':ScanSearch,'Rotate left':RotateCcw,'Rotate right':RotateCw,
  'Reset view rotation':RefreshCcw,'Mirror view':FlipHorizontal2,'Full screen':Maximize,
  'Move controls to the right':PanelRight,'Move controls to the left':PanelLeft,'Show colour and layers':Palette,'Show brush library':Brush,
  'Light theme':Sun,'Dark theme':Moon,'Allow mouse painting':Mouse,'Stylus-only painting':PenLine,'Rendering diagnostics':Activity,
  'Tools and shortcuts':Keyboard,
}
export {Monitor}
