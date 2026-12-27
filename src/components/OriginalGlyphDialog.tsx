import { useEffect, useRef } from "react";
import { originalGifs } from "../utils/gif-markup";

interface Props {
  readonly marker: string;
  readonly line: string;
  readonly onClose: () => void;
}

export function OriginalGlyphDialog({ marker, line, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const glyph = originalGifs.get(marker);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  if (!glyph) return null;

  function speak() {
    const utterance = new SpeechSynthesisUtterance(line);
    utterance.lang = "zh-TW";
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  return (
    <dialog className="glyph-info" ref={ref} onClose={onClose} aria-label="教育部原字圖">
      <header>
        <strong>教育部原字圖</strong>
        <form method="dialog">
          <button type="submit" aria-label="關閉">
            ×
          </button>
        </form>
      </header>
      <div className="glyph-info-reading">
        <img width="60" height="60" src={glyph.image} alt="原字形" />
        <div>
          <small>檢索、複製與朗讀用字</small>
          <div lang="zh-Hant">{glyph.text}</div>
        </div>
      </div>
      <a href={glyph.source} target="_blank" rel="noopener noreferrer">
        查看教育部原圖
      </a>
      {glyph.variantIds.map((id) => (
        <a
          key={id}
          href={`https://dict.variants.moe.edu.tw/search.jsp?ID=7&WORD=${encodeURIComponent(id)}&WORD=`}
          target="_blank"
          rel="noopener noreferrer"
        >
          異體字字典 · {id}
        </a>
      ))}
      {window.speechSynthesis && window.SpeechSynthesisUtterance && (
        <button type="button" onClick={speak}>
          朗讀這一段
        </button>
      )}
    </dialog>
  );
}
