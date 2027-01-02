// Digitalizador de notas: foto -> recorte -> PDF -> WhatsApp ou e-mail.
// Tudo acontece no aparelho. Nada vai para o servidor.
import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import type { CornerEditor } from 'scanic';
import { Camera, Check, ChevronLeft, Crop, Download, FileText, Image as ImageIcon, Loader2, Plus, RotateCw, Share2, Smartphone, Sparkles, Trash2 } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { useToast } from '../contexts/ToastContext';
import { Corners, SCAN_DAYS, fileSizeLabel, fullCorners, safeFileName, scanName } from '../utils/docScan';
import { PageImage, buildScanPdf, findCorners, makeThumb, normalizePhoto, photoToCanvas, renderPage } from '../utils/docScanImage';
import { ScanRecord, deleteScan, listScans, saveScan } from '../utils/scanStore';
import { downloadFile, saveOrShareFile } from '../utils/saveFile';
import { googleScan, prepareGoogleScan } from '../utils/googleScan';

interface Page {
  id: string;
  photo: Blob;
  corners: Corners;
  turns: number;
  clean: boolean;
  image: PageImage;
  url: string;
}

interface Props {
  userId: string;
  client?: string; // vem preenchido quando abre a partir de um frete
  onBack: () => void;
}

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const PDF_TITLE = 'Enviar nota em PDF';

const Thumb: React.FC<{ blob?: Blob }> = ({ blob }) => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url
    ? <img src={url} alt="" className="w-10 h-12 rounded-lg object-cover object-top border border-slate-200 dark:border-slate-600 bg-white shrink-0" />
    : <div className="w-10 h-12 rounded-lg bg-red-50 dark:bg-red-900/30 flex items-center justify-center shrink-0"><FileText className="w-5 h-5 text-red-500" /></div>;
};

// ---------- Ajustar os cantos ----------
const CornerAdjust: React.FC<{ page: Page; onApply: (c: Corners) => void; onCancel: () => void }> = ({ page, onApply, onCancel }) => {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<CornerEditor | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [{ createCornerEditor }, image] = await Promise.all([import('scanic'), photoToCanvas(page.photo)]);
      if (!alive || !host.current) return;
      editor.current = createCornerEditor({
        container: host.current,
        image,
        corners: page.corners,
        toolbar: { enabled: false },
        magnifier: { enabled: true, zoom: 2, size: 120 },
        theme: { accent: '#3b82f6', handleSize: 24 },
        onConfirm: onApply,
        onCancel,
      });
      setReady(true);
    })().catch(onCancel);
    return () => { alive = false; editor.current?.destroy(); editor.current = null; };
    // O editor é montado uma vez por página aberta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id]);

  return (
    <div className="space-y-3" data-testid="ajustar-cantos">
      <div>
        <h1 className="text-xl font-black text-slate-800 dark:text-white">Ajustar os cantos</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Arraste as 4 bolinhas até os cantos da nota.</p>
      </div>
      <div ref={host} className="relative w-full h-[62vh] rounded-2xl overflow-hidden bg-slate-900" style={{ touchAction: 'none' }} />
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onCancel} className="py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-black">Cancelar</button>
        <button onClick={() => editor.current?.confirm()} disabled={!ready} className="py-3.5 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black flex items-center justify-center gap-2 disabled:opacity-40" data-testid="aplicar-cantos">
          <Check className="w-5 h-5" /> Aplicar
        </button>
      </div>
    </div>
  );
};

export const DocumentScanner: React.FC<Props> = ({ userId, client, onBack }) => {
  const { success, error } = useToast();
  const confirm = useConfirm();
  const touch = isTouch();
  const native = Capacitor.isNativePlatform();

  const [recent, setRecent] = useState<ScanRecord[]>([]);
  const [pages, setPages] = useState<Page[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState(() => scanName(client));
  // O PDF fica pronto antes do toque em "Enviar": o iPhone só abre o
  // compartilhar se ele for chamado na hora do toque.
  const [pdf, setPdf] = useState<{ blob: Blob; thumb?: Blob; pages: number } | null>(null);
  const scan = useRef({ id: newId(), at: new Date().toISOString() });
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());
  const [googleReady, setGoogleReady] = useState(false);
  useEffect(() => { prepareGoogleScan().then(setGoogleReady); }, []);

  const active = pages.find(p => p.id === activeId) || pages[pages.length - 1];

  const loadRecent = () => listScans(userId).then(setRecent).catch(() => setRecent([]));
  useEffect(() => { loadRecent(); }, [userId]);
  useEffect(() => () => { urls.current.forEach(u => URL.revokeObjectURL(u)); }, []);

  useEffect(() => {
    setPdf(null);
    if (!pages.length) return;
    let alive = true;
    (async () => {
      const blob = await buildScanPdf(pages.map(p => p.image));
      const thumb = await makeThumb(pages[0].image).catch(() => undefined);
      if (alive) setPdf({ blob, thumb, pages: pages.length });
    })().catch(e => {
      console.error('Digitalizador: falha ao montar o PDF', e);
      if (alive) error('Não consegui montar o PDF. Tente de novo.');
    });
    return () => { alive = false; };
  }, [pages]);

  // Guarda sozinho no aparelho, para não perder a nota se a pessoa sair da tela.
  useEffect(() => {
    if (!pdf) return;
    const { id, at } = scan.current;
    const t = setTimeout(() => {
      saveScan({ id, at, userId, name, pages: pdf.pages, pdf: pdf.blob, thumb: pdf.thumb })
        .catch(e => console.error('Digitalizador: não foi possível guardar no aparelho', e));
    }, 300);
    return () => clearTimeout(t);
  }, [pdf, name, userId]);

  const makePage = async (base: Omit<Page, 'image' | 'url'>, photo?: HTMLCanvasElement): Promise<Page> => {
    const image = await renderPage(photo || await photoToCanvas(base.photo), base.corners, base.turns, base.clean);
    const url = URL.createObjectURL(image.blob);
    urls.current.add(url);
    return { ...base, image, url };
  };

  const addPhotos = async (files: FileList | null) => {
    const list = Array.from(files || []);
    if (!list.length) return;
    let notFound: string | null = null;
    for (let i = 0; i < list.length; i++) {
      setBusy(list.length > 1 ? `Digitalizando ${i + 1} de ${list.length}…` : 'Procurando as bordas da nota…');
      try {
        const photo = await normalizePhoto(list[i]);
        const canvas = await photoToCanvas(photo);
        const { corners, found } = await findCorners(canvas);
        const page = await makePage({ id: newId(), photo, corners, turns: 0, clean: true }, canvas);
        setPages(prev => [...prev, page]);
        setActiveId(page.id);
        if (!found) notFound = notFound || page.id;
      } catch (e) {
        console.error('Digitalizador: foto recusada', e);
        error('Não consegui abrir esta foto. Use uma imagem JPG ou PNG.');
      }
    }
    setBusy(null);
    if (notFound) {
      setActiveId(notFound);
      setAdjusting(notFound);
    }
  };

  // Câmera do Google quando o celular tem; senão, a câmera comum.
  const openCamera = async () => {
    if (!googleReady) { cameraInput.current?.click(); return; }
    let shots: Blob[] | null;
    try {
      shots = await googleScan();
    } catch (e) {
      console.error('Digitalizador: câmera do Google falhou', e);
      setGoogleReady(false);
      error('Não deu para abrir esta câmera. Toque de novo para usar a câmera do celular.');
      return;
    }
    if (!shots?.length) return;
    setBusy('Preparando a nota…');
    try {
      for (const shot of shots) {
        const photo = await normalizePhoto(shot);
        const canvas = await photoToCanvas(photo);
        const page = await makePage({ id: newId(), photo, corners: fullCorners(canvas.width, canvas.height), turns: 0, clean: false }, canvas);
        setPages(prev => [...prev, page]);
        setActiveId(page.id);
      }
    } catch (e) {
      console.error('Digitalizador: página recusada', e);
      error('Não consegui abrir a nota digitalizada. Tente de novo.');
    } finally {
      setBusy(null);
    }
  };

  const change = async (page: Page, patch: Partial<Pick<Page, 'corners' | 'turns' | 'clean'>>) => {
    setBusy('Ajustando…');
    try {
      const { image: _image, url: _url, ...base } = page;
      const next = await makePage({ ...base, ...patch });
      setPages(prev => prev.map(p => (p.id === page.id ? next : p)));
    } catch (e) {
      console.error('Digitalizador: falha no ajuste', e);
      error('Não consegui recortar assim. Confira os cantos.');
    } finally {
      setBusy(null);
    }
  };

  const reset = () => {
    setPages([]);
    setActiveId(null);
    setAdjusting(null);
    setName(scanName(client));
    scan.current = { id: newId(), at: new Date().toISOString() };
  };

  const removePage = async (page: Page) => {
    const last = pages.length === 1;
    const ok = await confirm({
      title: last ? 'Apagar esta nota?' : 'Apagar esta página?',
      message: last ? 'Ela sai deste aparelho e não dá para recuperar.' : 'As outras páginas continuam na nota.',
      confirmLabel: 'Apagar',
      danger: true,
    });
    if (!ok) return;
    if (last) {
      const id = scan.current.id;
      reset();
      await deleteScan(id).catch(() => {});
      loadRecent();
    } else {
      setPages(prev => prev.filter(p => p.id !== page.id));
      setActiveId(null);
    }
  };

  const send = async (blob: Blob, title: string) => {
    try {
      const r = await saveOrShareFile(blob, safeFileName(title), PDF_TITLE);
      if (r === 'downloaded') success('PDF baixado. Agora é só anexar no e-mail ou no WhatsApp.');
    } catch (e) {
      console.error('Digitalizador: falha ao enviar', e);
      error('Não consegui abrir o envio. Tente de novo.');
    }
  };

  const removeRecent = async (r: ScanRecord) => {
    const ok = await confirm({ title: 'Apagar esta nota?', message: 'Ela sai deste aparelho e não dá para recuperar.', confirmLabel: 'Apagar', danger: true });
    if (!ok) return;
    await deleteScan(r.id).catch(() => {});
    loadRecent();
  };

  const backToHome = async () => {
    // Grava já, sem esperar o intervalo do salvamento automático.
    if (pdf) {
      const { id, at } = scan.current;
      await saveScan({ id, at, userId, name, pages: pdf.pages, pdf: pdf.blob, thumb: pdf.thumb })
        .catch(() => error('Este aparelho não deixou guardar a nota. Envie o PDF antes de sair.'));
    }
    reset();
    loadRecent();
  };

  const inputs = (
    <>
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { addPhotos(e.target.files); e.target.value = ''; }} data-testid="campo-camera" />
      <input ref={galleryInput} type="file" accept="image/*" multiple className="hidden" onChange={e => { addPhotos(e.target.files); e.target.value = ''; }} data-testid="campo-galeria" />
    </>
  );

  const overlay = busy && (
    <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-sm flex flex-col items-center justify-center gap-3 text-white" role="status" data-testid="digitalizando">
      <Loader2 className="w-9 h-9 animate-spin" />
      <p className="font-bold">{busy}</p>
    </div>
  );

  const header = (title: string, back: () => void) => (
    <header className="flex items-center gap-1">
      <button onClick={back} className="p-2 -ml-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200" aria-label="Voltar"><ChevronLeft className="w-6 h-6" /></button>
      <h1 className="text-xl font-black text-slate-800 dark:text-white">{title}</h1>
    </header>
  );

  const adjustingPage = pages.find(p => p.id === adjusting);
  if (adjustingPage) {
    return (
      <div className="pb-8 max-w-2xl mx-auto">
        <CornerAdjust
          key={adjustingPage.id}
          page={adjustingPage}
          onCancel={() => setAdjusting(null)}
          onApply={c => { setAdjusting(null); change(adjustingPage, { corners: c }); }}
        />
        {overlay}
      </div>
    );
  }

  const primary = 'w-full py-3.5 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black flex items-center justify-center gap-2 disabled:opacity-50';
  const secondary = 'w-full py-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-black flex items-center justify-center gap-2 disabled:opacity-50';

  if (!active) {
    return (
      <div className="pb-8 space-y-4 max-w-2xl mx-auto" data-testid="digitalizador">
        {header('Digitalizar nota', onBack)}
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {client ? <>Nota do frete de <b className="text-slate-700 dark:text-slate-200">{client}</b>. </> : null}
          {touch ? 'Coloque a nota numa mesa mais escura que o papel e tire a foto de cima.' : 'Escolha uma foto da nota. O app recorta e gera o PDF.'}
        </p>
        <div className="space-y-2">
          {touch && <button onClick={openCamera} className={primary} data-testid="digitalizar-agora"><Camera className="w-5 h-5" /> Digitalizar agora</button>}
          <button onClick={() => galleryInput.current?.click()} className={touch ? secondary : primary} data-testid="escolher-foto"><ImageIcon className="w-5 h-5" /> {touch ? 'Escolher da galeria' : 'Escolher foto da nota'}</button>
        </div>
        {recent.length > 0 && (
          <section>
            <h2 className="text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 px-1 mb-1.5">Últimas digitalizadas</h2>
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700" data-testid="ultimas-notas">
              {recent.map(r => (
                <div key={r.id} className="flex items-center gap-3 p-3">
                  <Thumb blob={r.thumb} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-extrabold text-slate-800 dark:text-white truncate">{r.name}</p>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{r.pages} {r.pages === 1 ? 'página' : 'páginas'} · {fileSizeLabel(r.pdf.size)}</p>
                  </div>
                  <button onClick={() => send(r.pdf, r.name)} className="p-2.5 text-blue-600 dark:text-blue-400" aria-label={touch ? `Enviar ${r.name}` : `Baixar ${r.name}`}>{touch ? <Share2 className="w-5 h-5" /> : <Download className="w-5 h-5" />}</button>
                  <button onClick={() => removeRecent(r)} className="p-2.5 -ml-2 text-slate-400" aria-label={`Apagar ${r.name}`}><Trash2 className="w-5 h-5" /></button>
                </div>
              ))}
            </div>
          </section>
        )}
        <div className="flex gap-2.5 bg-blue-50 dark:bg-blue-900/20 text-blue-900 dark:text-blue-200 rounded-2xl p-3.5 text-[13px] leading-relaxed">
          <Smartphone className="w-5 h-5 shrink-0" />
          <span>As notas ficam só neste aparelho, por até {SCAN_DAYS} dias. Para guardar por mais tempo, salve ou envie o PDF.</span>
        </div>
        {inputs}
        {overlay}
      </div>
    );
  }

  const tool = 'flex flex-col items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 px-1.5 py-1 disabled:opacity-50';
  return (
    <div className="pb-8 space-y-3 max-w-2xl mx-auto" data-testid="conferir-nota">
      {header('Conferir e enviar', backToHome)}
      <div className="bg-slate-200/70 dark:bg-slate-800 rounded-2xl p-3 flex items-center justify-center h-[42vh]">
        <img src={active.url} alt="Nota digitalizada" className="max-w-full max-h-full shadow-lg" data-testid="previa-nota" />
      </div>
      <div className="flex justify-between gap-1">
        <button className={tool} onClick={() => setAdjusting(active.id)} data-testid="ajustar"><Crop className="w-5 h-5" /> Ajustar</button>
        <button className={tool} onClick={() => change(active, { turns: active.turns + 1 })} data-testid="girar"><RotateCw className="w-5 h-5" /> Girar</button>
        <button className={`${tool} ${active.clean ? '!text-blue-600 dark:!text-blue-400' : ''}`} onClick={() => change(active, { clean: !active.clean })} aria-pressed={active.clean} data-testid="limpar"><Sparkles className="w-5 h-5" /> {active.clean ? 'Limpa' : 'Original'}</button>
        <button className={tool} onClick={() => removePage(active)} data-testid="apagar-pagina"><Trash2 className="w-5 h-5" /> Apagar</button>
      </div>
      <div className="flex gap-2 overflow-x-auto no-scrollbar py-0.5" data-testid="paginas">
        {pages.map((p, i) => (
          <button key={p.id} onClick={() => setActiveId(p.id)} aria-label={`Página ${i + 1}`} className={`relative w-12 h-16 rounded-lg overflow-hidden border-2 bg-white shrink-0 ${p.id === active.id ? 'border-blue-600' : 'border-slate-300 dark:border-slate-600'}`}>
            <img src={p.url} alt="" className="w-full h-full object-cover object-top" />
            <span className="absolute right-0.5 bottom-0.5 bg-blue-600 text-white text-[10px] font-bold rounded px-1">{i + 1}</span>
          </button>
        ))}
        <button onClick={() => (touch ? openCamera() : galleryInput.current?.click())} className="w-12 h-16 rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 flex flex-col items-center justify-center text-[10px] font-bold shrink-0" data-testid="mais-pagina"><Plus className="w-5 h-5" />Página</button>
      </div>
      <label className="block">
        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Nome do arquivo</span>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={100} className="mt-1 w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white font-semibold text-base outline-none focus:border-brand" data-testid="nome-arquivo" />
      </label>
      <div className="space-y-2">
        <button onClick={() => pdf && send(pdf.blob, name)} disabled={!pdf} className={primary} data-testid="enviar-pdf">
          {!pdf ? <Loader2 className="w-5 h-5 animate-spin" /> : touch ? <Share2 className="w-5 h-5" /> : <Download className="w-5 h-5" />}
          {touch ? 'Enviar PDF' : 'Baixar PDF'}{pdf ? ` (${fileSizeLabel(pdf.blob.size)})` : ''}
        </button>
        {touch && !native && (
          <button onClick={() => { if (pdf) { downloadFile(pdf.blob, safeFileName(name)); success('PDF salvo no celular.'); } }} disabled={!pdf} className={secondary} data-testid="salvar-pdf"><Download className="w-5 h-5" /> Salvar no celular</button>
        )}
      </div>
      {touch && <p className="text-xs text-center text-slate-500 dark:text-slate-400">Em "Enviar PDF", escolha o WhatsApp ou o e-mail e depois o cliente.</p>}
      {inputs}
      {overlay}
    </div>
  );
};
