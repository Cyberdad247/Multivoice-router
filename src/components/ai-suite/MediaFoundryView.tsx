import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Film,
  Music,
  Archive,
  Sparkles,
  Upload,
  Download,
  Trash2,
  Loader2,
  AlertTriangle,
  Wand2,
  BookmarkCheck,
  Play,
  Globe,
} from 'lucide-react';
import { toast } from 'sonner';
import { AiMediaAsset } from '../../types/ecosystem';
import { Persona } from '../../types/persona';
import { aiMediaService } from '../../lib/firestore';
import { createPlayableAudioUrl } from '../../lib/audio-utils';

interface MediaFoundryViewProps {
  selectedPersona: Persona;
  isAuthenticated: boolean;
}

type FoundrySubTab = 'image' | 'video' | 'music' | 'archive';

const ASPECT_RATIOS = ['16:9', '1:1', '9:16', '4:3', '3:4'] as const;

export function MediaFoundryView({ selectedPersona, isAuthenticated }: MediaFoundryViewProps) {
  const [subTab, setSubTab] = useState<FoundrySubTab>('image');

  // Image Forge state (gemini-nano-banana-2.1)
  const [imagePrompt, setImagePrompt] = useState(
    `Obsidian and brushed antique gold ceremonial portrait inspired by ${selectedPersona.name}, dramatic cathedral rim lighting, architectural precision, dark slate backdrop`
  );
  const [imageAspect, setImageAspect] = useState<string>('16:9');
  const [imageSize, setImageSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [useSearchGrounding, setUseSearchGrounding] = useState(false);
  const [editSourceImage, setEditSourceImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [generatedImage, setGeneratedImage] = useState<{
    base64: string;
    mimeType: string;
    caption: string;
    prompt: string;
  } | null>(null);

  // Video Forge state (gemini-omni-1.2-flash Interactions API)
  const [videoPrompt, setVideoPrompt] = useState(
    'Slow cinematic dolly shot through an obsidian war-room illuminated by warm golden sconces, subtle atmospheric dust motes drifting across holographic tactical maps'
  );
  const [videoAspect, setVideoAspect] = useState<'16:9' | '9:16'>('16:9');
  const [videoDuration, setVideoDuration] = useState<4 | 6 | 8>(8);
  const [videoResolution, setVideoResolution] = useState<'720p' | '1080p'>('720p');
  const [videoSourceImage, setVideoSourceImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [generatedVideo, setGeneratedVideo] = useState<{
    url: string;
    mimeType: string;
    prompt: string;
  } | null>(null);

  // Music Vault state (lyria-3-clip-preview / lyria-3-pro-preview)
  const [musicPrompt, setMusicPrompt] = useState(
    'Stoic cinematic orchestral ambient cue at 84 BPM in D minor, deep cello ostinato, subtle brass swells, brushed percussion, dark medieval citadel atmosphere, instrumental'
  );
  const [musicMode, setMusicMode] = useState<'clip' | 'pro'>('clip');
  const [musicSourceImage, setMusicSourceImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [isGeneratingMusic, setIsGeneratingMusic] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [generatedMusic, setGeneratedMusic] = useState<{
    url: string;
    mimeType: string;
    lyrics: string;
    model: string;
    prompt: string;
  } | null>(null);

  // Saved Archive state
  const [savedAssets, setSavedAssets] = useState<AiMediaAsset[]>([]);
  const [isLoadingArchive, setIsLoadingArchive] = useState(false);

  const imageUploadRef = useRef<HTMLInputElement | null>(null);
  const videoImageUploadRef = useRef<HTMLInputElement | null>(null);
  const musicImageUploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (generatedVideo?.url) URL.revokeObjectURL(generatedVideo.url);
      if (generatedMusic?.url) URL.revokeObjectURL(generatedMusic.url);
    };
  }, [generatedVideo?.url, generatedMusic?.url]);

  const loadArchive = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoadingArchive(true);
    try {
      const assets = await aiMediaService.listAssets();
      setSavedAssets(assets);
    } catch (err) {
      console.warn('Could not load saved media archive:', err);
    } finally {
      setIsLoadingArchive(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadArchive();
  }, [loadArchive]);

  const readFileAsBase64 = (file: File): Promise<{ base64: string; mimeType: string; name: string }> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        resolve({
          base64: commaIdx >= 0 ? result.slice(commaIdx + 1) : result,
          mimeType: file.type || 'image/png',
          name: file.name,
        });
      };
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(file);
    });

  const handleGenerateImage = async () => {
    if (!imagePrompt.trim() || isGeneratingImage) return;
    setIsGeneratingImage(true);
    setImageError(null);
    try {
      const res = await fetch('/api/ai/media/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: imagePrompt.trim(),
          aspectRatio: imageAspect,
          imageSize,
          useSearchGrounding,
          sourceImageBase64: editSourceImage?.base64,
          sourceMimeType: editSourceImage?.mimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Image generation failed (${res.status})`);
      }
      setGeneratedImage({
        base64: data.imageBase64,
        mimeType: data.mimeType || 'image/png',
        caption: data.caption || '',
        prompt: imagePrompt.trim(),
      });
      toast.success('Image forged with Gemini Nano Banana 2.1.');
    } catch (err: any) {
      const msg = err?.message || 'Image generation failed.';
      setImageError(msg);
      toast.error(msg);
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const handleGenerateVideo = async () => {
    if (!videoPrompt.trim() || isGeneratingVideo) return;
    setIsGeneratingVideo(true);
    setVideoError(null);
    try {
      const res = await fetch('/api/ai/media/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: videoPrompt.trim(),
          aspectRatio: videoAspect,
          duration: videoDuration,
          resolution: videoResolution,
          sourceImageBase64: videoSourceImage?.base64,
          sourceMimeType: videoSourceImage?.mimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Video generation failed (${res.status})`);
      }
      if (generatedVideo?.url) URL.revokeObjectURL(generatedVideo.url);
      const byteStr = window.atob(data.videoBase64);
      const bytes = new Uint8Array(byteStr.length);
      for (let i = 0; i < byteStr.length; i++) bytes[i] = byteStr.charCodeAt(i);
      const blob = new Blob([bytes], { type: data.mimeType || 'video/mp4' });
      const url = URL.createObjectURL(blob);
      setGeneratedVideo({
        url,
        mimeType: data.mimeType || 'video/mp4',
        prompt: videoPrompt.trim(),
      });
      toast.success('Video rendered via Gemini Omni 1.2 Flash.');
    } catch (err: any) {
      const msg = err?.message || 'Video generation failed.';
      setVideoError(msg);
      toast.error(msg);
    } finally {
      setIsGeneratingVideo(false);
    }
  };

  const handleGenerateMusic = async () => {
    if (!musicPrompt.trim() || isGeneratingMusic) return;
    setIsGeneratingMusic(true);
    setMusicError(null);
    try {
      const res = await fetch('/api/ai/media/music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: musicPrompt.trim(),
          mode: musicMode,
          sourceImageBase64: musicSourceImage?.base64,
          sourceMimeType: musicSourceImage?.mimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Music generation failed (${res.status})`);
      }
      if (generatedMusic?.url) URL.revokeObjectURL(generatedMusic.url);
      const url = createPlayableAudioUrl(data.audioBase64, data.mimeType || 'audio/mpeg');
      setGeneratedMusic({
        url,
        mimeType: data.mimeType || 'audio/mpeg',
        lyrics: data.lyrics || '',
        model: data.model || 'lyria-3-clip-preview',
        prompt: musicPrompt.trim(),
      });
      toast.success(`Audio score forged via ${data.model}.`);
    } catch (err: any) {
      const msg = err?.message || 'Music generation failed.';
      setMusicError(msg);
      toast.error(msg);
    } finally {
      setIsGeneratingMusic(false);
    }
  };

  const handleSaveAsset = async (asset: Omit<AiMediaAsset, 'id' | 'createdAt'>) => {
    const record: AiMediaAsset = {
      ...asset,
      id: `media_${Date.now().toString(36)}`,
      createdAt: new Date().toISOString(),
    };
    setSavedAssets((prev) => [record, ...prev]);
    if (!isAuthenticated) {
      toast.info('Saved to this session. Sign in to archive permanently.');
      return;
    }
    try {
      await aiMediaService.saveAsset(record);
      toast.success('Media asset archived to Citadel Vault.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save asset to archive.');
    }
  };

  const handleDeleteAsset = async (id: string) => {
    setSavedAssets((prev) => prev.filter((a) => a.id !== id));
    if (isAuthenticated) {
      try {
        await aiMediaService.deleteAsset(id);
      } catch (err) {
        console.error('Failed to delete archived asset:', err);
      }
    }
  };

  const handleAnimateGeneratedImage = () => {
    if (!generatedImage) return;
    setVideoSourceImage({
      base64: generatedImage.base64,
      mimeType: generatedImage.mimeType,
      name: 'forged-image.png',
    });
    setVideoPrompt(`Subtle cinematic motion and atmospheric lighting shift animating: ${generatedImage.prompt}`);
    setSubTab('video');
    toast.info('Loaded forged image into Video Forge for animation.');
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-Navigation */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#d0b27a]">
            Camelot AI Suite · Generative Forge
          </p>
          <h2 className="font-serif text-2xl font-medium text-[#f0eee8] mt-1">
            Media Foundry
          </h2>
          <p className="text-xs text-[#939ba9] mt-1">
            Forge visual artifacts, animate scenes via Interactions API, and compose original scores with Lyria 3.
          </p>
        </div>

        <div className="flex items-center gap-1 border border-white/10 rounded-md p-1 bg-[#0d1117]">
          {(
            [
              { id: 'image', label: 'Image Forge', icon: ImageIcon },
              { id: 'video', label: 'Video Forge', icon: Film },
              { id: 'music', label: 'Music Vault', icon: Music },
              { id: 'archive', label: `Archive (${savedAssets.length})`, icon: Archive },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'text-[#939ba9] hover:text-[#f0eee8]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SUB-TAB 1: IMAGE FORGE */}
      {subTab === 'image' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-5 space-y-4 bg-[#0d1117] border border-white/10 rounded-lg p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[#f0eee8]">Image Directive</h3>
              <span className="text-[11px] font-mono text-[#939ba9]">gemini-nano-banana-2.1</span>
            </div>

            <textarea
              value={imagePrompt}
              onChange={(e) => setImagePrompt(e.target.value)}
              rows={4}
              placeholder="Describe the artwork, architectural study, or tactical illustration to generate or edit..."
              className="w-full rounded-md bg-[#080b10] border border-white/10 px-3 py-2.5 text-sm text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-mono uppercase text-[#939ba9] mb-1.5">
                  Aspect Ratio
                </label>
                <select
                  value={imageAspect}
                  onChange={(e) => setImageAspect(e.target.value)}
                  className="w-full rounded-md bg-[#080b10] border border-white/10 px-2.5 py-2 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                >
                  {ASPECT_RATIOS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-[#939ba9] mb-1.5">
                  Resolution
                </label>
                <select
                  value={imageSize}
                  onChange={(e) => setImageSize(e.target.value as '1K' | '2K' | '4K')}
                  className="w-full rounded-md bg-[#080b10] border border-white/10 px-2.5 py-2 text-xs text-[#f0eee8] focus:outline-none focus:border-[#d0b27a]"
                >
                  <option value="1K">1K Standard</option>
                  <option value="2K">2K High-Res</option>
                  <option value="4K">4K Ultra</option>
                </select>
              </div>
            </div>

            {/* Optional Reference Image for Editing */}
            <div className="border border-dashed border-white/15 rounded-md p-3 bg-[#080b10]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#939ba9]">
                  {editSourceImage ? `Editing: ${editSourceImage.name}` : 'Optional: Upload reference image to edit'}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    ref={imageUploadRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        setEditSourceImage(await readFileAsBase64(file));
                      } catch {
                        toast.error('Unable to load reference image.');
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => imageUploadRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload</span>
                  </button>
                  {editSourceImage && (
                    <button
                      type="button"
                      onClick={() => setEditSourceImage(null)}
                      className="text-xs text-[#939ba9] hover:text-rose-400"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[#939ba9] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useSearchGrounding}
                onChange={(e) => setUseSearchGrounding(e.target.checked)}
                className="accent-[#d0b27a]"
              />
              <Globe className="w-3.5 h-3.5 text-[#d0b27a]" />
              <span>Ground visual details with Google Search</span>
            </label>

            {imageError && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>{imageError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerateImage}
              disabled={isGeneratingImage || !imagePrompt.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#d0b27a] text-[#080b10] font-medium text-xs hover:bg-[#efdaab] disabled:opacity-50 transition-colors"
            >
              {isGeneratingImage ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Forging Artwork...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{editSourceImage ? 'Apply Image Edit' : 'Generate Image'}</span>
                </>
              )}
            </button>
          </div>

          <div className="xl:col-span-7 bg-[#0d1117] border border-white/10 rounded-lg p-5 flex flex-col justify-between min-h-[400px]">
            {generatedImage ? (
              <div className="space-y-4">
                <div className="rounded-md overflow-hidden border border-white/10 bg-[#080b10] flex items-center justify-center">
                  <img
                    src={`data:${generatedImage.mimeType};base64,${generatedImage.base64}`}
                    alt={generatedImage.prompt}
                    className="max-h-[420px] w-auto object-contain"
                  />
                </div>
                {generatedImage.caption && (
                  <p className="text-xs text-[#939ba9] leading-relaxed">{generatedImage.caption}</p>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={handleAnimateGeneratedImage}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#d0b27a]/15 border border-[#d0b27a]/40 text-[#efdaab] text-xs hover:bg-[#d0b27a]/25"
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>Animate in Video Forge</span>
                  </button>
                  <a
                    href={`data:${generatedImage.mimeType};base64,${generatedImage.base64}`}
                    download={`camelot-forge-${Date.now()}.png`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/15 text-xs text-[#f0eee8] hover:border-white/30"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PNG</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveAsset({
                        kind: 'image',
                        prompt: generatedImage.prompt,
                        model: 'gemini-nano-banana-2.1',
                        aspectRatio: imageAspect,
                        resolution: imageSize,
                        dataUrl:
                          generatedImage.base64.length < 480000
                            ? `data:${generatedImage.mimeType};base64,${generatedImage.base64}`
                            : undefined,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/15 text-xs text-[#f0eee8] hover:border-[#d0b27a]/60"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5 text-[#d0b27a]" />
                    <span>Save to Archive</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-14 px-6">
                <ImageIcon className="w-10 h-10 text-[#d0b27a]/50 mb-3" />
                <p className="font-serif text-lg text-[#f0eee8]">Image Canvas Ready</p>
                <p className="text-xs text-[#939ba9] max-w-sm mt-1">
                  Enter a visual brief or upload an image to edit. Generated artwork can be handed directly to Video Forge.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: VIDEO FORGE */}
      {subTab === 'video' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-5 space-y-4 bg-[#0d1117] border border-white/10 rounded-lg p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[#f0eee8]">Motion & Scene Brief</h3>
              <span className="text-[11px] font-mono text-[#939ba9]">gemini-omni-1.2-flash</span>
            </div>

            <textarea
              value={videoPrompt}
              onChange={(e) => setVideoPrompt(e.target.value)}
              rows={4}
              placeholder="Describe camera motion, lighting progression, and scene atmosphere..."
              className="w-full rounded-md bg-[#080b10] border border-white/10 px-3 py-2.5 text-sm text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
            />

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-mono uppercase text-[#939ba9] mb-1.5">
                  Aspect
                </label>
                <select
                  value={videoAspect}
                  onChange={(e) => setVideoAspect(e.target.value as '16:9' | '9:16')}
                  className="w-full rounded-md bg-[#080b10] border border-white/10 px-2 py-2 text-xs text-[#f0eee8]"
                >
                  <option value="16:9">16:9 Wide</option>
                  <option value="9:16">9:16 Portrait</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-[#939ba9] mb-1.5">
                  Duration
                </label>
                <select
                  value={videoDuration}
                  onChange={(e) => setVideoDuration(Number(e.target.value) as 4 | 6 | 8)}
                  className="w-full rounded-md bg-[#080b10] border border-white/10 px-2 py-2 text-xs text-[#f0eee8]"
                >
                  <option value={4}>4 sec</option>
                  <option value={6}>6 sec</option>
                  <option value={8}>8 sec</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase text-[#939ba9] mb-1.5">
                  Resolution
                </label>
                <select
                  value={videoResolution}
                  onChange={(e) => setVideoResolution(e.target.value as '720p' | '1080p')}
                  className="w-full rounded-md bg-[#080b10] border border-white/10 px-2 py-2 text-xs text-[#f0eee8]"
                >
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                </select>
              </div>
            </div>

            <div className="border border-dashed border-white/15 rounded-md p-3 bg-[#080b10]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#939ba9] truncate">
                  {videoSourceImage ? `Start Frame: ${videoSourceImage.name}` : 'Optional: Upload start frame to animate'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={videoImageUploadRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setVideoSourceImage(await readFileAsBase64(file));
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => videoImageUploadRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Frame</span>
                  </button>
                  {videoSourceImage && (
                    <button
                      type="button"
                      onClick={() => setVideoSourceImage(null)}
                      className="text-xs text-[#939ba9] hover:text-rose-400"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            {videoError && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>{videoError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerateVideo}
              disabled={isGeneratingVideo || !videoPrompt.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#d0b27a] text-[#080b10] font-medium text-xs hover:bg-[#efdaab] disabled:opacity-50 transition-colors"
            >
              {isGeneratingVideo ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Rendering Video via Interactions API...</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>{videoSourceImage ? 'Animate Start Frame' : 'Generate Video'}</span>
                </>
              )}
            </button>
          </div>

          <div className="xl:col-span-7 bg-[#0d1117] border border-white/10 rounded-lg p-5 flex flex-col justify-between min-h-[400px]">
            {generatedVideo ? (
              <div className="space-y-4">
                <video
                  src={generatedVideo.url}
                  controls
                  autoPlay
                  loop
                  className="w-full max-h-[420px] rounded-md border border-white/10 bg-black"
                />
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                  <a
                    href={generatedVideo.url}
                    download={`camelot-motion-${Date.now()}.mp4`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/15 text-xs text-[#f0eee8] hover:border-white/30"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download MP4</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveAsset({
                        kind: 'video',
                        prompt: generatedVideo.prompt,
                        model: 'gemini-omni-1.2-flash',
                        aspectRatio: videoAspect,
                        resolution: videoResolution,
                        duration: `${videoDuration}s`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/15 text-xs text-[#f0eee8] hover:border-[#d0b27a]/60"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5 text-[#d0b27a]" />
                    <span>Archive Metadata</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-14 px-6">
                <Film className="w-10 h-10 text-[#d0b27a]/50 mb-3" />
                <p className="font-serif text-lg text-[#f0eee8]">Interactions Video Deck</p>
                <p className="text-xs text-[#939ba9] max-w-sm mt-1">
                  Powered by Gemini Omni 1.2 Flash Interactions API for 16:9 widescreen and 9:16 portrait motion synthesis.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: MUSIC VAULT */}
      {subTab === 'music' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-5 space-y-4 bg-[#0d1117] border border-white/10 rounded-lg p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[#f0eee8]">Score Direction</h3>
              <span className="text-[11px] font-mono text-[#939ba9]">
                {musicMode === 'pro' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview'}
              </span>
            </div>

            <textarea
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              rows={4}
              placeholder="Specify genre, tempo (BPM), instrumentation, key, and mood..."
              className="w-full rounded-md bg-[#080b10] border border-white/10 px-3 py-2.5 text-sm text-[#f0eee8] placeholder:text-[#939ba9]/60 focus:outline-none focus:border-[#d0b27a]"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMusicMode('clip')}
                className={`px-3 py-2 rounded-md border text-xs text-left transition-colors ${
                  musicMode === 'clip'
                    ? 'border-[#d0b27a] bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'border-white/10 bg-[#080b10] text-[#939ba9]'
                }`}
              >
                <div className="font-medium">Lyria 3 Clip</div>
                <div className="text-[11px] opacity-75">30-second high-fidelity cue</div>
              </button>
              <button
                type="button"
                onClick={() => setMusicMode('pro')}
                className={`px-3 py-2 rounded-md border text-xs text-left transition-colors ${
                  musicMode === 'pro'
                    ? 'border-[#d0b27a] bg-[#d0b27a]/15 text-[#efdaab]'
                    : 'border-white/10 bg-[#080b10] text-[#939ba9]'
                }`}
              >
                <div className="font-medium">Lyria 3 Pro</div>
                <div className="text-[11px] opacity-75">Full-length structured track</div>
              </button>
            </div>

            {/* Optional Inspiration Image for Multimodal Music Direction */}
            <div className="border border-dashed border-white/15 rounded-md p-3 bg-[#080b10]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#939ba9] truncate">
                  {musicSourceImage
                    ? `Inspiration: ${musicSourceImage.name}`
                    : 'Optional: Attach inspiration image for mood & orchestration'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={musicImageUploadRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        setMusicSourceImage(await readFileAsBase64(file));
                      } catch {
                        toast.error('Unable to load inspiration image.');
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => musicImageUploadRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs border border-white/15 text-[#f0eee8] hover:border-[#d0b27a]/60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Image</span>
                  </button>
                  {musicSourceImage && (
                    <button
                      type="button"
                      onClick={() => setMusicSourceImage(null)}
                      className="text-xs text-[#939ba9] hover:text-rose-400"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            {musicError && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>{musicError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerateMusic}
              disabled={isGeneratingMusic || !musicPrompt.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#d0b27a] text-[#080b10] font-medium text-xs hover:bg-[#efdaab] disabled:opacity-50 transition-colors"
            >
              {isGeneratingMusic ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Streaming Composition from Lyria...</span>
                </>
              ) : (
                <>
                  <Music className="w-4 h-4" />
                  <span>Compose Soundtrack</span>
                </>
              )}
            </button>
          </div>

          <div className="xl:col-span-7 bg-[#0d1117] border border-white/10 rounded-lg p-5 flex flex-col justify-between min-h-[380px]">
            {generatedMusic ? (
              <div className="space-y-4">
                <div className="p-4 rounded-md border border-white/10 bg-[#080b10] space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#efdaab]">Mastered Audio Output</span>
                    <span className="font-mono text-[#939ba9]">{generatedMusic.model}</span>
                  </div>
                  <audio src={generatedMusic.url} controls className="w-full" />
                </div>
                {generatedMusic.lyrics && (
                  <div className="p-4 rounded-md border border-white/10 bg-[#080b10] max-h-[200px] overflow-y-auto">
                    <p className="text-[11px] font-mono uppercase text-[#d0b27a] mb-2">
                      Composition Notes & Lyrics
                    </p>
                    <pre className="text-xs text-[#f0eee8] whitespace-pre-wrap font-sans leading-relaxed">
                      {generatedMusic.lyrics}
                    </pre>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                  <a
                    href={generatedMusic.url}
                    download={`camelot-score-${Date.now()}.mp3`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/15 text-xs text-[#f0eee8] hover:border-white/30"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download MP3</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveAsset({
                        kind: 'music',
                        prompt: generatedMusic.prompt,
                        model: generatedMusic.model,
                        lyrics: generatedMusic.lyrics.slice(0, 320),
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/15 text-xs text-[#f0eee8] hover:border-[#d0b27a]/60"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5 text-[#d0b27a]" />
                    <span>Save to Archive</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-14 px-6">
                <Music className="w-10 h-10 text-[#d0b27a]/50 mb-3" />
                <p className="font-serif text-lg text-[#f0eee8]">Lyria Acoustic Stage</p>
                <p className="text-xs text-[#939ba9] max-w-sm mt-1">
                  Compose original chamber scores, tactical ambient loops, or vocal tracks via Lyria 3 streaming synthesis.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: ARCHIVE */}
      {subTab === 'archive' && (
        <div className="space-y-4">
          {isLoadingArchive ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#939ba9]">
              <Loader2 className="w-4 h-4 animate-spin text-[#d0b27a]" />
              <span>Loading Citadel Media Archive...</span>
            </div>
          ) : savedAssets.length === 0 ? (
            <div className="bg-[#0d1117] border border-white/10 rounded-lg py-16 text-center">
              <Archive className="w-9 h-9 text-[#d0b27a]/40 mx-auto mb-3" />
              <p className="font-serif text-lg text-[#f0eee8]">Archive Empty</p>
              <p className="text-xs text-[#939ba9] mt-1">
                Generated images, video briefs, and audio scores you save will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {savedAssets.map((asset) => (
                <div
                  key={asset.id}
                  className="bg-[#0d1117] border border-white/10 rounded-lg p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    {asset.dataUrl && asset.kind === 'image' && (
                      <img
                        src={asset.dataUrl}
                        alt={asset.prompt.slice(0, 60)}
                        className="w-full h-40 object-cover rounded border border-white/10"
                      />
                    )}
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#939ba9]">
                      <span className="uppercase text-[#d0b27a]">{asset.kind}</span>
                      <span>{asset.model}</span>
                    </div>
                    <h4 className="text-sm font-medium text-[#f0eee8] line-clamp-1">
                      {asset.prompt.slice(0, 52)}
                    </h4>
                    <p className="text-xs text-[#939ba9] line-clamp-3">{asset.prompt}</p>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        if (asset.kind === 'image') {
                          setImagePrompt(asset.prompt);
                          setSubTab('image');
                        } else if (asset.kind === 'video') {
                          setVideoPrompt(asset.prompt);
                          setSubTab('video');
                        } else {
                          setMusicPrompt(asset.prompt);
                          setSubTab('music');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 text-xs text-[#efdaab] hover:underline"
                    >
                      <Play className="w-3 h-3" />
                      <span>Load Prompt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAsset(asset.id)}
                      className="text-xs text-[#939ba9] hover:text-rose-400 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
