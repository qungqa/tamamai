"use client";

import { useState, useEffect } from "react";

// === 타마마의 기분 상태 ===
export type Mood = "idle" | "happy" | "thinking" | "angry";

interface Props {
  mood: Mood;
  isProfessor: boolean;
}

// 기분 → 이미지 파일 매핑
const MOOD_IMAGES: Record<string, string> = {
  idle: "/tamama/tamama_default.png",
  happy: "/tamama/tamama_happy.png",
  thinking: "/tamama/tamama_thinking.png",
  angry: "/tamama/tamama_angry.png",
};

const PROFESSOR_IMAGE = "/tamama/tamama_professor.png";

export default function PixelTamama({ mood, isProfessor }: Props) {
  // 이미지 전환 시 부드러운 효과를 위한 상태
  const [currentSrc, setCurrentSrc] = useState(MOOD_IMAGES.idle);

  useEffect(() => {
    if (isProfessor) {
      setCurrentSrc(PROFESSOR_IMAGE);
    } else {
      setCurrentSrc(MOOD_IMAGES[mood] || MOOD_IMAGES.idle);
    }
  }, [mood, isProfessor]);

  return (
    <div className="flex justify-center items-end h-[200px] overflow-hidden">
      <img
        src={currentSrc}
        alt={`타마마 - ${isProfessor ? "교수님 모드" : mood}`}
        className="h-[180px] w-auto animate-tamama-bounce"
        style={{ imageRendering: "pixelated" }}
        draggable={false}
      />
    </div>
  );
}
