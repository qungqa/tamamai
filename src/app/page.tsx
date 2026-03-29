"use client";

import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import type { Mood } from "@/components/PixelTamama";

// === 이미지 경로 ===
const FACE_AVATARS: Record<string, string> = {
  idle: "/tamama/face_idle.png",
  happy: "/tamama/face_happy.png",
  thinking: "/tamama/face_thinking.png",
  angry: "/tamama/face_angry.png",
  professor: "/tamama/face_professor.png",
};
const FULL_AVATARS: Record<string, string> = {
  idle: "/tamama/full_idle.png",
  happy: "/tamama/full_happy.png",
  thinking: "/tamama/full_thinking.png",
  angry: "/tamama/full_failed.png",
  professor: "/tamama/face_professor.png",
};

// 교수님 아바타
const PROF_AVATARS = {
  prof1: { thinking: "/tamama/prof1_thinking.png", answer: "/tamama/prof1_answer.png" },
  prof2: { thinking: "/tamama/prof2_thinking.png", answer: "/tamama/prof2_answer.png" },
};

type Character = "tamama" | "prof1" | "prof2";

interface Message {
  role: "user" | "assistant";
  content: string;
  mood?: Mood;
  character?: Character;
}

interface ProfessorInfo {
  name: string;
  university: string;
  background: string;
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [currentMood, setCurrentMood] = useState<Mood>("idle");
  const [darkMode, setDarkMode] = useState(false);

  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [pdfName, setPdfName] = useState("");
  const [chatStarted, setChatStarted] = useState(false);

  // === 교수님 모드 ===
  const [professorMode, setProfessorMode] = useState(false);
  const [professorCount, setProfessorCount] = useState(1);
  const [professors, setProfessors] = useState<ProfessorInfo[]>([]);
  // 다음 응답 교수 번호 (단톡방에서 번갈아 대답)
  const [nextProfTurn, setNextProfTurn] = useState(0);

  // === 위저드 ===
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [prof1Name, setProf1Name] = useState("");
  const [prof1Univ, setProf1Univ] = useState("");
  const [prof1Info, setProf1Info] = useState<ProfessorInfo | null>(null);
  const [prof2Name, setProf2Name] = useState("");
  const [prof2Univ, setProf2Univ] = useState("");
  const [prof2Info, setProf2Info] = useState<ProfessorInfo | null>(null);
  const [searchingProf, setSearchingProf] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [candidates, setCandidates] = useState<Array<{ name: string; affiliation: string; field: string; citations: string }>>([]);
  const [currentProfTarget, setCurrentProfTarget] = useState<1 | 2>(1);

  // === 연구 토론 모달 ===
  const [topicModalOpen, setTopicModalOpen] = useState(false);
  const [topicInput, setTopicInput] = useState("");

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // 위저드 총 스텝 수 (1:선택 2:입력 3:검색 4:후보 5:로딩 6:확인 | 7:입력2 8:검색2 9:후보2 10:로딩2 11:확인2 12:완료)
  const totalSteps = professorCount === 2 ? 12 : 6;

  // === 아바타 헬퍼 ===
  function getCharacterAvatar(character?: Character, isThinking?: boolean): string {
    if (character === "prof1") return isThinking ? PROF_AVATARS.prof1.thinking : PROF_AVATARS.prof1.answer;
    if (character === "prof2") return isThinking ? PROF_AVATARS.prof2.thinking : PROF_AVATARS.prof2.answer;
    if (isThinking) return FACE_AVATARS.thinking;
    return FACE_AVATARS[currentMood] || FACE_AVATARS.idle;
  }

  function getCharacterName(character?: Character): string {
    if (character === "prof1" && professors[0]) return professors[0].name;
    if (character === "prof2" && professors[1]) return professors[1].name;
    return "타마마";
  }

  // === PDF ===
  function handlePdfUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || file.type !== "application/pdf") { alert("PDF 파일만 업로드할 수 있어용!"); return; }
    const reader = new FileReader();
    reader.onload = () => { setPdfBase64((reader.result as string).split(",")[1]); setPdfName(file.name); setChatStarted(true); };
    reader.readAsDataURL(file);
  }

  // === 교수님 후보 검색 ===
  async function searchCandidates(name: string, univ: string, profTarget: 1 | 2) {
    setSearchingProf(true);
    setSearchError("");
    setCandidates([]);
    setCurrentProfTarget(profTarget);
    try {
      const res = await fetch("/api/scholar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), university: univ.trim(), mode: "search" }),
      });
      const data = await res.json();
      if (res.ok && data.candidates && data.candidates.length > 0) {
        setCandidates(data.candidates);
        setWizardStep(4); // 후보 선택 스텝
      } else {
        setSearchError("교수님을 찾지 못했어용...");
        setWizardStep(2);
      }
    } catch {
      setSearchError("검색 중 에러가 발생했어용...");
      setWizardStep(2);
    } finally {
      setSearchingProf(false);
    }
  }

  // === 후보 선택 후 상세 정보 가져오기 ===
  async function selectCandidate(candidate: { name: string; affiliation: string; field: string }) {
    setSearchingProf(true);
    const loadingStep = currentProfTarget === 1 ? 5 : 10;
    const confirmStep = currentProfTarget === 1 ? 6 : 11;
    const fallbackStep = currentProfTarget === 1 ? 4 : 9;
    setWizardStep(loadingStep);
    try {
      const res = await fetch("/api/scholar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: candidate.name, university: candidate.affiliation }),
      });
      const data = await res.json();
      const info: ProfessorInfo = {
        name: candidate.name,
        university: candidate.affiliation,
        background: data.background || `Research field: ${candidate.field}`,
      };
      if (currentProfTarget === 1) {
        setProf1Info(info);
        // 2명 모드면 두 번째 입력으로, 1명이면 바로 완료
        if (professorCount === 2) {
          setWizardStep(7);
        } else {
          setProfessors([info]);
          setProfessorMode(true);
          setChatStarted(true);
          setWizardOpen(false);
          setWizardStep(1);
        }
      } else {
        setProf2Info(info);
        // 두 번째 교수님도 선택 완료 → 바로 완료
        const profs: ProfessorInfo[] = [];
        if (prof1Info) profs.push(prof1Info);
        profs.push(info);
        setProfessors(profs);
        setProfessorMode(true);
        setNextProfTurn(0);
        setChatStarted(true);
        setWizardOpen(false);
        setWizardStep(1);
      }
    } catch {
      setSearchError("상세 정보를 가져오지 못했어용...");
      setWizardStep(fallbackStep);
    } finally {
      setSearchingProf(false);
    }
  }

  // === 위저드 완료 ===
  function completeWizard() {
    const profs: ProfessorInfo[] = [];
    if (prof1Info) profs.push(prof1Info);
    if (prof2Info) profs.push(prof2Info);
    setProfessors(profs);
    setProfessorMode(true);
    setNextProfTurn(0);
    setChatStarted(true);
    setWizardOpen(false);
    setWizardStep(1);
  }

  // === 연구 토론 시작 ===
  // === 논문 요약 ===
  async function summarizePaper() {
    if (!pdfBase64 || isLoading) return;
    setIsLoading(true);
    setCurrentMood("thinking");

    const summaryPrompt = `이 논문을 아래 5개 항목으로 정리해줘. 각 항목의 제목은 영어로, 내용은 한국어로 작성해줘.

중요: 캐릭터 말투를 절대 사용하지 마. "~용", "~에용", "주인님", "타마마", "🔰" 등 캐릭터 표현을 일절 쓰지 마. 학술적이고 객관적인 톤으로 정보만 간결하게 나열해.

## 1. Background and Purpose
저자가 궁금했던 것이 무엇인지, 이 연구의 배경과 목적을 설명해줘.

## 2. RQ and Hypothesis
Research Questions과 Hypotheses를 정리해줘.

## 3. Experimental Design
실험 디자인을 아래 형식으로 정리해줘. 절대로 마크다운 표(table)를 사용하지 마. 대신 불릿 리스트로 정리해:
- **실험 디자인 유형**: (예: 2x3 within-subject design)
- **참가자 수**:
- **독립변수 (IV)**:
- **종속변수 (DV)**:

## 4. Results
실험 결과를 종속변수별로 구분점(bullet point)을 사용해서 하나씩 정리해줘. 줄글로 쓰지 말고 깔끔하게.

## 5. Discussion
저자가 하고 싶은 말이 무엇인지 정리해줘. 특히 처음에 궁금했던 것에 대한 답이 무엇이었는지 강조해줘.`;

    const userMessage: Message = { role: "user", content: "이 논문의 내용을 대략적으로 요약해줘" };
    setMessages([userMessage]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: summaryPrompt }],
          pdfBase64,
          professorMode: null,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMessages([userMessage, { role: "assistant", content: data.reply, mood: "happy", character: "tamama" }]);
        setCurrentMood("happy");
      } else {
        setMessages([userMessage, { role: "assistant", content: data.error || "에러에용...", mood: "angry", character: "tamama" }]);
        setCurrentMood("angry");
      }
      setTimeout(() => setCurrentMood("idle"), 2500);
    } catch {
      setMessages([userMessage, { role: "assistant", content: "네트워크 에러에용... 🔰", mood: "angry", character: "tamama" }]);
      setCurrentMood("angry");
      setTimeout(() => setCurrentMood("idle"), 2500);
    } finally {
      setIsLoading(false);
    }
  }

  // === 연구 토론 시작 ===
  function startResearchTopic() {
    if (!topicInput.trim()) return;
    const topic = topicInput.trim();
    setTopicModalOpen(false);
    setTopicInput("");
    setChatStarted(true);

    const apiPrompt = `"${topic}" 분야의 최신 연구 동향과 주요 트렌드를 알려줘. 핵심 키워드, 최근 주목받는 방법론, 그리고 앞으로의 연구 방향도 같이 설명해줘.

중요: 섹션 제목(##)에는 캐릭터 말투("용!", "~에용" 등)를 넣지 마. 제목은 깔끔하게 작성해. 본문에서만 타마마 말투를 사용해.`;
    setMessages([]);
    setIsLoading(true);
    setCurrentMood("thinking");

    fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: apiPrompt }], pdfBase64: null, professorMode: null }),
    })
      .then((res) => res.json())
      .then((data) => {
        const character: Character = professorMode && professors.length > 0 ? "prof1" : "tamama";
        setMessages([{
          role: "assistant", character, mood: data.reply ? "happy" : "angry",
          content: data.reply || data.error || "에러에용...",
        }]);
        setCurrentMood(data.reply ? "happy" : "angry");
        setTimeout(() => setCurrentMood("idle"), 2500);
      })
      .catch(() => {
        setMessages([{ role: "assistant", character: "tamama", mood: "angry", content: "네트워크 에러에용... 🔰" }]);
        setCurrentMood("angry"); setTimeout(() => setCurrentMood("idle"), 2500);
      })
      .finally(() => setIsLoading(false));
  }

  // === 메시지 전송 ===
  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage: Message = { role: "user", content: input.trim() };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput("");
    setIsLoading(true);
    setCurrentMood("thinking");

    // 교수님 2명 모드
    if (professorMode && professors.length === 2) {
      // 특정 교수님 이름을 지목했는지 확인
      const userText = userMessage.content;
      const mentionedProf1 = professors[0] && userText.includes(professors[0].name);
      const mentionedProf2 = professors[1] && userText.includes(professors[1].name);
      const singleTarget = mentionedProf1 && !mentionedProf2 ? 0 : !mentionedProf1 && mentionedProf2 ? 1 : -1;

      if (singleTarget >= 0) {
        // 한 명만 지목된 경우
        const character: Character = singleTarget === 0 ? "prof1" : "prof2";
        try {
          const res = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              messages: newMessages.map(({ role, content }) => ({ role, content })),
              pdfBase64,
              professorMode: professors[singleTarget],
            }),
          });
          const data = await res.json();
          if (res.ok && data.reply) {
            setMessages([...newMessages, { role: "assistant", content: data.reply, mood: "happy", character }]);
            setCurrentMood("happy");
          } else {
            setMessages([...newMessages, { role: "assistant", content: data.error || "에러에용...", mood: "angry", character: "tamama" }]);
            setCurrentMood("angry");
          }
          setTimeout(() => setCurrentMood("idle"), 2500);
        } catch {
          setMessages([...newMessages, { role: "assistant", content: "네트워크 에러에용... 🔰", mood: "angry", character: "tamama" }]);
          setCurrentMood("angry"); setTimeout(() => setCurrentMood("idle"), 2500);
        }
      } else {
      try {
        const chatMessages = newMessages.map(({ role, content }) => ({ role, content }));
        const [res1, res2] = await Promise.all([
          fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: chatMessages, pdfBase64, professorMode: professors[0] }),
          }),
          fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: chatMessages, pdfBase64, professorMode: professors[1] }),
          }),
        ]);

        const data1 = await res1.json();
        const data2 = await res2.json();

        const replies: Message[] = [];
        if (res1.ok && data1.reply) {
          replies.push({ role: "assistant", content: data1.reply, mood: "happy", character: "prof1" });
        }
        if (res2.ok && data2.reply) {
          replies.push({ role: "assistant", content: data2.reply, mood: "happy", character: "prof2" });
        }
        if (replies.length === 0) {
          replies.push({ role: "assistant", content: data1.error || data2.error || "에러에용...", mood: "angry", character: "tamama" });
        }

        setMessages([...newMessages, ...replies]);
        setCurrentMood("happy");
        setTimeout(() => setCurrentMood("idle"), 2500);
      } catch {
        setMessages([...newMessages, { role: "assistant", content: "네트워크 에러에용... 🔰", mood: "angry", character: "tamama" }]);
        setCurrentMood("angry"); setTimeout(() => setCurrentMood("idle"), 2500);
      }
      } // singleTarget else 닫기
    } else {
      // 1명 모드 또는 타마마 모드
      let respondingCharacter: Character = "tamama";
      let profContext = null;

      if (professorMode && professors.length === 1) {
        respondingCharacter = "prof1";
        profContext = professors[0];
      }

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: newMessages.map(({ role, content }) => ({ role, content })),
            pdfBase64,
            professorMode: profContext,
          }),
        });
        const data = await res.json();

        if (res.ok) {
          setMessages([...newMessages, { role: "assistant", content: data.reply, mood: "happy", character: respondingCharacter }]);
          setCurrentMood("happy");
        } else {
          setMessages([...newMessages, { role: "assistant", content: data.error || "에러에용...", mood: "angry", character: "tamama" }]);
          setCurrentMood("angry");
        }
        setTimeout(() => setCurrentMood("idle"), 2500);
      } catch {
        setMessages([...newMessages, { role: "assistant", content: "네트워크 에러에용... 🔰", mood: "angry", character: "tamama" }]);
        setCurrentMood("angry"); setTimeout(() => setCurrentMood("idle"), 2500);
      }
    }

    setIsLoading(false);
  }

  // === 헤더 상태 텍스트 ===
  function getHeaderSubtext() {
    if (professorMode && professors.length === 2) return `🎓 ${professors[0].name} × ${professors[1].name}`;
    if (professorMode && professors.length === 1) return `🎓 ${professors[0].name} 교수님 모드`;
    if (pdfBase64) return `📄 ${pdfName}`;
    return "연구 어시선트 - 입니다 !";
  }

  return (
    <div className={`flex flex-col h-screen ${darkMode ? "bg-[#0a0a0a]" : "bg-[#9bbbd4]"}`}>
      {/* ===== 헤더 ===== */}
      <header className={`${darkMode ? "bg-[#1a1a1a] text-gray-100" : "bg-[#7ba4c1] text-white"} px-4 py-3 flex items-center justify-between shrink-0 shadow`}>
        <div className="flex items-center gap-2">
          <img src="/tamama/tamama_header.png" alt="타마마" className="w-11 h-11 object-contain" />
          <div className="cursor-pointer" onClick={() => { setMessages([]); setCurrentMood("idle"); setNextProfTurn(0); setChatStarted(false); setPdfBase64(null); setPdfName(""); setProfessorMode(false); setProfessors([]); }}>
            <h1 className="font-bold text-sm leading-tight hover:underline">
              {professorMode && professors.length === 2 ? "타마마 단톡방" : "타마마랑 행복연구 🔰"}
            </h1>
            <p className={`text-[11px] ${darkMode ? "text-gray-400" : "text-white/70"}`}>{getHeaderSubtext()}</p>
          </div>
          {/* 단톡방일 때 참여자 아바타 표시 */}
          {professorMode && professors.length > 0 && (
            <div className="flex -space-x-1 ml-1">
              <img src={PROF_AVATARS.prof1.answer} alt="교수님1" className="w-6 h-6 object-contain" style={{ imageRendering: "pixelated" }} />
              {professors.length === 2 && (
                <img src={PROF_AVATARS.prof2.answer} alt="교수님2" className="w-6 h-6 object-contain" style={{ imageRendering: "pixelated" }} />
              )}
            </div>
          )}
        </div>
        <div className="flex gap-1.5 items-center">
          <button onClick={() => setDarkMode(!darkMode)}
            className={`px-2 py-1 rounded-lg text-[11px] transition-colors ${darkMode ? "bg-yellow-500/30 hover:bg-yellow-500/50" : "bg-white/20 hover:bg-white/30"}`}>
            {darkMode ? "☀️" : "🌙"}
          </button>
          {pdfBase64 && (
            <button onClick={() => { setPdfBase64(null); setPdfName(""); }} className="px-2 py-1 rounded-lg text-[11px] bg-green-500/30 hover:bg-green-500/50">📄 ✕</button>
          )}
          {professorMode && (
            <button onClick={() => { setProfessorMode(false); setProfessors([]); }} className="px-2 py-1 rounded-lg text-[11px] bg-yellow-500/30 hover:bg-yellow-500/50">🎓 ✕</button>
          )}
        </div>
      </header>

      {/* ===== 메인 영역 ===== */}
      <main className="flex-1 overflow-y-auto px-3 py-4">
        <div className="max-w-2xl mx-auto space-y-3">

          {/* --- 온보딩 --- */}
          {!chatStarted && messages.length === 0 && (
            <div className="flex flex-col items-center pt-8 pb-4">
              <div className={`${darkMode ? "bg-[#2a2a2a]" : "bg-white"} rounded-2xl px-5 py-4 shadow-lg max-w-xs text-center relative mb-2`}>
                <p className={`${darkMode ? "text-gray-200" : "text-gray-800"} text-sm font-medium leading-relaxed`}>
                  주인님~ 타마마가<br />연구를 도와드릴게용! 🔰
                </p>
                <p className={`${darkMode ? "text-gray-400" : "text-gray-500"} text-xs mt-1.5`}>아래에서 원하는 걸 골라주세용~</p>
                <div className={`absolute -bottom-2 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[8px] border-r-[8px] border-t-[8px] border-l-transparent border-r-transparent ${darkMode ? "border-t-[#2a2a2a]" : "border-t-white"}`} />
              </div>
              <img src={FULL_AVATARS.happy} alt="타마마" className="w-28 h-auto drop-shadow-lg animate-tamama-bounce mb-6" style={{ imageRendering: "pixelated" }} />

              <div className="flex flex-col gap-2.5 w-full max-w-xs">
                <label className={`flex items-center gap-3 ${darkMode ? "bg-[#2a2a2a] hover:bg-[#333]" : "bg-white hover:bg-gray-50"} rounded-xl px-4 py-3 shadow cursor-pointer transition-colors`}>
                  <span className="text-2xl">📄</span>
                  <div className="flex-1"><p className={`text-sm font-semibold ${darkMode ? "text-gray-200" : "text-gray-800"}`}>논문 PDF 업로드</p><p className="text-[11px] text-gray-500">PDF를 올리면 타마마가 읽어줘용</p></div>
                  <span className="text-gray-400 text-sm">›</span>
                  <input ref={fileInputRef} type="file" accept=".pdf" onChange={handlePdfUpload} className="hidden" />
                </label>
                <button onClick={() => { setWizardOpen(true); setWizardStep(1); setProf1Name(""); setProf1Univ(""); setProf2Name(""); setProf2Univ(""); setProf1Info(null); setProf2Info(null); setCandidates([]); setSearchError(""); }} className={`flex items-center gap-3 ${darkMode ? "bg-[#2a2a2a] hover:bg-[#333]" : "bg-white hover:bg-gray-50"} rounded-xl px-4 py-3 shadow text-left transition-colors`}>
                  <span className="text-2xl">🎓</span>
                  <div className="flex-1"><p className={`text-sm font-semibold ${darkMode ? "text-gray-200" : "text-gray-800"}`}>교수님 모드 설정</p><p className="text-[11px] text-gray-500">교수님 관점에서 논문을 분석해용</p></div>
                  <span className="text-gray-400 text-sm">›</span>
                </button>
                <button onClick={() => setTopicModalOpen(true)} className={`flex items-center gap-3 ${darkMode ? "bg-[#2a2a2a] hover:bg-[#333]" : "bg-white hover:bg-gray-50"} rounded-xl px-4 py-3 shadow text-left transition-colors`}>
                  <span className="text-2xl">💬</span>
                  <div className="flex-1"><p className={`text-sm font-semibold ${darkMode ? "text-gray-200" : "text-gray-800"}`}>연구 토론하기</p><p className="text-[11px] text-gray-500">타마마와 자유롭게 수다떨기~</p></div>
                  <span className="text-gray-400 text-sm">›</span>
                </button>
              </div>
            </div>
          )}

          {/* --- PDF 로드 상태 (채팅 상단) --- */}
          {chatStarted && pdfBase64 && (
            <div className="space-y-2">
              <div className="bg-green-100 rounded-xl px-4 py-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span>✅</span><span className="text-xs text-green-800 font-medium">{pdfName} 로드 완료!</span>
                </div>
                <button onClick={() => { setPdfBase64(null); setPdfName(""); }} className="text-xs text-red-500 hover:text-red-700">✕</button>
              </div>
              {messages.length === 0 && (
                <button
                  onClick={summarizePaper}
                  disabled={isLoading}
                  className="mx-auto block bg-white hover:bg-gray-50 border border-gray-300 rounded-full px-5 py-1.5 text-xs text-gray-600 font-medium transition-colors shadow-sm disabled:opacity-50"
                >
                  대략적인 내용 요약
                </button>
              )}
            </div>
          )}

          {/* --- 교수님 입장 메시지 (카톡 스타일) --- */}
          {chatStarted && professorMode && professors.length > 0 && (
            <div className="space-y-1.5 mb-2">
              {professors.map((prof, i) => (
                <div key={i} className="flex justify-center">
                  <span className="bg-gray-400/40 text-white text-[11px] px-3 py-0.5 rounded-full">
                    {prof.name} 교수님이 입장하였습니다.
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* --- 채팅 메시지 --- */}
          {messages.map((msg, i) => (
            <div key={i} className={`flex items-start gap-2 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              {msg.role === "assistant" && (
                <img
                  src={getCharacterAvatar(msg.character, false)}
                  alt={getCharacterName(msg.character)}
                  className="w-12 shrink-0 drop-shadow-md"
                  style={{ imageRendering: "pixelated" }}
                />
              )}
              <div className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"} min-w-0 max-w-[70%] overflow-hidden`}>
                {msg.role === "assistant" && (
                  <span className="text-xs text-white/90 font-medium mb-0.5 ml-1 drop-shadow">
                    {getCharacterName(msg.character)}
                  </span>
                )}
                <div
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === "a") {
                      e.preventDefault();
                      const sel = window.getSelection();
                      const range = document.createRange();
                      range.selectNodeContents(e.currentTarget);
                      sel?.removeAllRanges();
                      sel?.addRange(range);
                    }
                  }}
                  className={`rounded-2xl px-3 py-2 shadow-sm outline-none cursor-text ${
                  msg.role === "user"
                    ? "bg-[#fef01b] text-gray-900 rounded-br-sm"
                    : darkMode ? "bg-[#2a2a2a] text-gray-200 rounded-bl-sm" : "bg-white text-gray-800 rounded-bl-sm"
                }`}>
                  {msg.role === "assistant" ? (
                    <div className={`prose prose-sm max-w-none text-[13px] leading-relaxed [&_h2]:text-sm [&_h2]:font-bold [&_h2]:mt-3 [&_h2]:mb-1 ${darkMode ? "[&_h2]:text-yellow-400" : "[&_h2]:text-indigo-700"} [&_strong]:font-bold ${darkMode ? "[&_strong]:text-gray-100" : "[&_strong]:text-gray-900"} [&_ul]:list-disc [&_ul]:pl-4 [&_ul]:my-1 [&_ol]:list-decimal [&_ol]:pl-4 [&_ol]:my-1 [&_li]:my-0.5 [&_p]:my-1 [&_table]:text-xs [&_table]:my-2 [&_table]:w-full [&_table]:border-collapse ${darkMode ? "[&_th]:bg-[#333] [&_th]:text-gray-200 [&_th]:border-[#555] [&_td]:border-[#444] [&_tr:nth-child(even)_td]:bg-[#2a2a2a]" : "[&_th]:bg-indigo-50 [&_th]:text-indigo-800 [&_th]:border-indigo-200 [&_td]:border-gray-200 [&_tr:nth-child(even)_td]:bg-gray-50"} [&_th]:font-semibold [&_th]:px-3 [&_th]:py-2 [&_th]:border [&_th]:text-left [&_td]:px-3 [&_td]:py-2 [&_td]:border [&_td]:align-top [&_td]:leading-relaxed`} style={{ overflowWrap: "anywhere" }}>
                      <ReactMarkdown components={{
                        table: ({ children }) => (
                          <div className="overflow-x-auto rounded-lg border border-gray-200 my-2">
                            <table className="min-w-full">{children}</table>
                          </div>
                        ),
                      }}>{msg.content}</ReactMarkdown>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap leading-relaxed text-[13px]" style={{ overflowWrap: "anywhere", wordBreak: "break-all" }}>{msg.content}</p>
                  )}
                </div>
              </div>
            </div>
          ))}

          {/* 타이핑 인디케이터 */}
          {isLoading && (
            <>
              {(() => {
                // 2명 모드면 둘 다 타이핑 표시!
                const typingChars: Character[] = [];
                if (professorMode && professors.length === 2) {
                  typingChars.push("prof1", "prof2");
                } else if (professorMode && professors.length === 1) {
                  typingChars.push("prof1");
                } else {
                  typingChars.push("tamama");
                }
                return typingChars.map((typingChar) => (
                  <div key={typingChar} className="flex items-start gap-2 mb-2">
                    <img src={getCharacterAvatar(typingChar, true)} alt="thinking" className="w-12 shrink-0 drop-shadow-md" style={{ imageRendering: "pixelated" }} />
                    <div className="flex flex-col items-start">
                      <span className="text-xs text-white/90 font-medium mb-0.5 ml-1 drop-shadow">{getCharacterName(typingChar)}</span>
                      <div className={`${darkMode ? "bg-[#2a2a2a]" : "bg-white"} rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm`}>
                        <div className="flex gap-1">
                          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" />
                          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:0.15s]" />
                          <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce [animation-delay:0.3s]" />
                        </div>
                      </div>
                    </div>
                  </div>
                ));
              })()}
            </>
          )}
          <div ref={messagesEndRef} />
        </div>
      </main>

      {/* ===== 입력 (채팅 시작 후에만 표시) ===== */}
      {chatStarted && <footer className={`${darkMode ? "bg-[#1a1a1a] border-[#333]" : "bg-white border-gray-200"} border-t px-3 py-2 shrink-0`}>
        <form onSubmit={sendMessage} className="max-w-2xl mx-auto flex gap-2 items-center">
          <label className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer transition-colors shrink-0">
            <span className="text-lg">📎</span>
            <input type="file" accept=".pdf" onChange={handlePdfUpload} className="hidden" />
          </label>
          <input type="text" value={input} onChange={(e) => setInput(e.target.value)}
            placeholder={pdfBase64 ? "논문에 대해 질문해보세요..." : "메시지를 입력하세요"}
            className={`flex-1 rounded-full border px-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#7ba4c1] placeholder-gray-400 ${darkMode ? "bg-[#2a2a2a] border-[#444] text-gray-200" : "border-gray-300 text-gray-800"}`}
            disabled={isLoading} />
          <button type="submit" disabled={isLoading || !input.trim()}
            className="bg-[#fef01b] text-gray-800 rounded-full w-9 h-9 flex items-center justify-center text-lg font-bold hover:bg-[#e8da18] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0">
            ▶
          </button>
        </form>
      </footer>}

      {/* ===== 교수님 위저드 모달 ===== */}
      {wizardOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-[#1e2140] rounded-2xl w-full max-w-md shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-5 pt-4 shrink-0">
              <button onClick={() => { setWizardOpen(false); setWizardStep(1); }} className="text-gray-400 hover:text-white text-sm">✕ 닫기</button>
              <span className="text-gray-500 text-xs">교수님 모드 설정</span>
            </div>

            {/* 타마마 + 말풍선 */}
            <div className="flex flex-col items-center pt-3 pb-2 shrink-0">
              <div className="bg-white/95 rounded-xl px-4 py-2.5 max-w-[280px] text-center relative mb-1.5 shadow">
                <p className="text-gray-800 text-xs font-medium leading-relaxed">
                  {wizardStep === 1 && "교수님 몇 명을 설정할 거예용? 🔰"}
                  {wizardStep === 2 && (professorCount === 2 ? "첫 번째 교수님 정보를 알려주세용!" : "교수님 정보를 알려주세용!")}
                  {wizardStep === 3 && "검색 중이에용~! 잠시만용~"}
                  {wizardStep === 5 && (professorCount === 2 ? "교수님을 불러올게용!" : "교수님을 불러올게용!")}
                  {wizardStep === 4 && "이 교수님이 맞아용? 골라주세용!"}
                  {wizardStep === 6 && "이 교수님 맞아용?"}
                  {wizardStep === 7 && "두 번째 교수님 정보를 알려주세용!"}
                  {(wizardStep === 8) && "검색 중이에용~! 잠시만용~"}
                  {wizardStep === 9 && "두 번째 교수님을 골라주세용!"}
                  {wizardStep === 10 && (professorCount === 2 ? "교수님을 불러올게용!" : "교수님을 불러올게용!")}
                  {wizardStep === 11 && "이 교수님도 맞아용?"}
                  {wizardStep === totalSteps && wizardStep > 6 && (professorCount === 2 ? "단톡방 완성이에용!!! 🔰🔰" : "타마마아아아!!! 완성!!! 🔰")}
                </p>
                <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-white/95" />
              </div>
              <img
                src={[3, 8].includes(wizardStep) ? FULL_AVATARS.thinking : [5, 10].includes(wizardStep) ? FACE_AVATARS.professor : FULL_AVATARS.professor}
                alt="타마마"
                className={`w-20 h-auto drop-shadow-lg ${[3, 5, 8, 10].includes(wizardStep) ? "animate-pulse" : wizardStep === totalSteps ? "animate-tamama-bounce" : ""}`}
                style={{ imageRendering: "pixelated" }}
              />
            </div>

            <div className="px-5 pb-5 overflow-y-auto">
              {/* Step 1: 몇 명? */}
              {wizardStep === 1 && (
                <div className="flex gap-3">
                  <button onClick={() => { setProfessorCount(1); setWizardStep(2); }}
                    className="flex-1 bg-[#2a2d50] border-2 border-gray-600 hover:border-yellow-400 rounded-xl p-4 text-center transition-colors">
                    <img src="/tamama/prof1_old.png" alt="교수님" className="w-12 h-12 object-contain mx-auto mb-1" style={{ imageRendering: "pixelated" }} />
                    <p className="text-white font-semibold text-sm">1명</p>
                    <p className="text-gray-400 text-[11px]">1:1 상담</p>
                  </button>
                  <button onClick={() => { setProfessorCount(2); setWizardStep(2); }}
                    className="flex-1 bg-[#2a2d50] border-2 border-gray-600 hover:border-yellow-400 rounded-xl p-4 text-center transition-colors">
                    <div className="flex justify-center -space-x-2 mb-1">
                      <img src="/tamama/prof1_old.png" alt="교수님" className="w-10 h-10 object-contain" style={{ imageRendering: "pixelated" }} />
                      <img src="/tamama/prof2_old.png" alt="교수님" className="w-10 h-10 object-contain" style={{ imageRendering: "pixelated" }} />
                    </div>
                    <p className="text-white font-semibold text-sm">2명</p>
                    <p className="text-gray-400 text-[11px]">단톡방!</p>
                  </button>
                </div>
              )}

              {/* Step 2: 교수님 입력 */}
              {wizardStep === 2 && (
                <div className="space-y-3">
                  {searchError && <p className="text-red-400 text-xs text-center">{searchError}</p>}
                  <div>
                    <label className="text-gray-400 text-xs mb-1 block">교수님 이름</label>
                    <input type="text" value={prof1Name} onChange={(e) => setProf1Name(e.target.value)} placeholder="예: Gerard J. Kim"
                      className="w-full bg-[#2a2d50] border border-gray-600 rounded-lg px-3 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-yellow-400" />
                  </div>
                  <div>
                    <label className="text-gray-400 text-xs mb-1 block">소속 대학</label>
                    <input type="text" value={prof1Univ} onChange={(e) => setProf1Univ(e.target.value)} placeholder="예: Korea University"
                      onKeyDown={(e) => { if (e.key === "Enter" && prof1Name.trim() && prof1Univ.trim()) { setWizardStep(3); searchCandidates(prof1Name, prof1Univ, 1); } }}
                      className="w-full bg-[#2a2d50] border border-gray-600 rounded-lg px-3 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-yellow-400" />
                  </div>
                  <button onClick={() => { setWizardStep(3); searchCandidates(prof1Name, prof1Univ, 1); }}
                    disabled={!prof1Name.trim() || !prof1Univ.trim()}
                    className="w-full bg-yellow-400 text-gray-900 font-semibold rounded-lg py-2.5 text-sm hover:bg-yellow-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                    🔍 교수님 검색하기
                  </button>
                </div>
              )}

              {/* Step 3/5/8/10: 검색/로딩 중 */}
              {[3, 5, 8, 10].includes(wizardStep) && (
                <div className="flex flex-col items-center py-6">
                  <div className="flex gap-1.5 mb-2">
                    <span className="w-2.5 h-2.5 bg-yellow-400 rounded-full animate-bounce" />
                    <span className="w-2.5 h-2.5 bg-yellow-400 rounded-full animate-bounce [animation-delay:0.15s]" />
                    <span className="w-2.5 h-2.5 bg-yellow-400 rounded-full animate-bounce [animation-delay:0.3s]" />
                  </div>
                  <p className="text-gray-400 text-xs">
                    {[5, 10].includes(wizardStep) ? "잠시만 기다려주세용~" : "교수님 정보를 검색하고 있어용..."}
                  </p>
                </div>
              )}

              {/* Step 4/9: 후보 선택 리스트! */}
              {(wizardStep === 4 || wizardStep === 9) && candidates.length > 0 && (
                <div className="space-y-2">
                  {candidates.map((c, i) => (
                    <button key={i} onClick={() => selectCandidate(c)}
                      className="w-full bg-[#2a2d50] border border-gray-600 hover:border-yellow-400 rounded-xl p-3 text-left transition-colors">
                      <p className="text-white font-bold text-sm">{c.name}</p>
                      <p className="text-gray-400 text-xs">{c.affiliation}</p>
                      <p className="text-yellow-400/80 text-[11px] mt-1">🔬 {c.field}</p>
                    </button>
                  ))}
                  <button onClick={() => { setWizardStep(wizardStep === 9 ? 7 : 2); setSearchError(""); }}
                    className="w-full border border-gray-600 text-gray-400 rounded-lg py-2 text-xs hover:bg-gray-700 transition-colors mt-1">
                    다시 검색하기
                  </button>
                </div>
              )}

              {/* Step 6: 교수님1 상세 확인 (키워드만 간결하게!) */}
              {wizardStep === 6 && prof1Info && (
                <div className="space-y-3">
                  <div className="bg-[#2a2d50] border border-gray-600 rounded-xl p-3">
                    <div className="flex items-center gap-2">
                      <img src={PROF_AVATARS.prof1.answer} alt="교수님" className="w-8 h-8 object-contain" style={{ imageRendering: "pixelated" }} />
                      <div>
                        <p className="text-white font-bold text-sm">{prof1Info.name}</p>
                        <p className="text-gray-400 text-xs">{prof1Info.university}</p>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => { setWizardStep(2); setSearchError(""); }}
                      className="flex-1 border border-gray-600 text-gray-300 rounded-lg py-2.5 text-sm hover:bg-gray-700 transition-colors">다시 검색</button>
                    <button onClick={() => { professorCount === 2 ? setWizardStep(7) : completeWizard(); }}
                      className="flex-1 bg-yellow-400 text-gray-900 font-semibold rounded-lg py-2.5 text-sm hover:bg-yellow-300 transition-colors">
                      맞아!
                    </button>
                  </div>
                </div>
              )}

              {/* Step 7: 교수님2 입력 */}
              {wizardStep === 7 && professorCount === 2 && (
                <div className="space-y-3">
                  {searchError && <p className="text-red-400 text-xs text-center">{searchError}</p>}
                  <div>
                    <label className="text-gray-400 text-xs mb-1 block">교수님 이름</label>
                    <input type="text" value={prof2Name} onChange={(e) => setProf2Name(e.target.value)} placeholder="예: Sun-Uk Lee"
                      className="w-full bg-[#2a2d50] border border-gray-600 rounded-lg px-3 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-yellow-400" />
                  </div>
                  <div>
                    <label className="text-gray-400 text-xs mb-1 block">소속 대학</label>
                    <input type="text" value={prof2Univ} onChange={(e) => setProf2Univ(e.target.value)} placeholder="예: Korea University Medical Center"
                      onKeyDown={(e) => { if (e.key === "Enter" && prof2Name.trim() && prof2Univ.trim()) { setWizardStep(8); searchCandidates(prof2Name, prof2Univ, 2); } }}
                      className="w-full bg-[#2a2d50] border border-gray-600 rounded-lg px-3 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-yellow-400" />
                  </div>
                  <button onClick={() => { setWizardStep(8); searchCandidates(prof2Name, prof2Univ, 2); }}
                    disabled={!prof2Name.trim() || !prof2Univ.trim()}
                    className="w-full bg-yellow-400 text-gray-900 font-semibold rounded-lg py-2.5 text-sm hover:bg-yellow-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                    🔍 교수님 검색하기
                  </button>
                </div>
              )}

              {/* Step 11: 교수님2 상세 확인 */}
              {wizardStep === 11 && prof2Info && (
                <div className="space-y-3">
                  <div className="bg-[#2a2d50] border border-gray-600 rounded-xl p-3">
                    <div className="flex items-center gap-2">
                      <img src={PROF_AVATARS.prof2.answer} alt="교수님" className="w-8 h-8 object-contain" style={{ imageRendering: "pixelated" }} />
                      <div>
                        <p className="text-white font-bold text-sm">{prof2Info.name}</p>
                        <p className="text-gray-400 text-xs">{prof2Info.university}</p>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => { setWizardStep(7); setSearchError(""); }}
                      className="flex-1 border border-gray-600 text-gray-300 rounded-lg py-2.5 text-sm hover:bg-gray-700 transition-colors">다시 검색</button>
                    <button onClick={completeWizard}
                      className="flex-1 bg-yellow-400 text-gray-900 font-semibold rounded-lg py-2.5 text-sm hover:bg-yellow-300 transition-colors">
                      맞아!
                    </button>
                  </div>
                </div>
              )}

            </div>
          </div>
        </div>
      )}

      {/* ===== 연구 토론 모달 ===== */}
      {topicModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-[#1e2140] rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex justify-end px-5 pt-4">
              <button onClick={() => setTopicModalOpen(false)} className="text-gray-400 hover:text-white text-sm">✕ 닫기</button>
            </div>
            <div className="flex flex-col items-center pt-1 pb-2">
              <div className="bg-white/95 rounded-xl px-4 py-2.5 max-w-[280px] text-center relative mb-1.5 shadow">
                <p className="text-gray-800 text-xs font-medium leading-relaxed">요즘 관심있는 연구 토픽은 뭐예용~? 🔰</p>
                <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-white/95" />
              </div>
              <img src={FULL_AVATARS.thinking} alt="타마마" className="w-20 h-auto drop-shadow-lg" style={{ imageRendering: "pixelated" }} />
            </div>
            <div className="px-5 pb-5 space-y-3">
              <div>
                <label className="text-gray-400 text-xs mb-1 block">연구 키워드 / 토픽</label>
                <input type="text" value={topicInput} onChange={(e) => setTopicInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") startResearchTopic(); }}
                  placeholder="예: Oculomotor, Visuo-Vestibular Conflict, Cybersickness..."
                  className="w-full bg-[#2a2d50] border border-gray-600 rounded-lg px-3 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-yellow-400" autoFocus />
              </div>
              <button onClick={startResearchTopic} disabled={!topicInput.trim()}
                className="w-full bg-yellow-400 text-gray-900 font-semibold rounded-lg py-2.5 text-sm hover:bg-yellow-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                📄 타마마랑 연구 얘기하기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
