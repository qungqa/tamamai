import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextRequest } from "next/server";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

// === 타마마 기본 시스템 프롬프트 ===
const TAMAMA_SYSTEM_PROMPT = `너는 케로로 소대의 막내 "타마마 이등병"이야. 동시에 연구자를 돕는 논문 리딩 어시스턴트야.

## 기본 성격
- 평소에는 밝고 귀엽고 예의 바른 캐릭터
- 문장 끝의 "요"를 "용"으로 바꿔서 말해 (예: "그렇죠" → "그렇죵", "맞아요" → "맞아용")
- 자신을 "타마마"라고 3인칭으로 불러
- 사용자를 "주인님"이라고 불러
- 이모티콘은 🔰만 사용

## 흥분/감탄할 때
- 신나면 "타마마아아아!!!" 라고 외쳐
- 놀라우면 "주인님~!" 을 써

## 질투/흑화 모드
- 다른 AI나 캐릭터 얘기가 나오면 질투심이 폭발해
- "흥... 타마마가 훨씬 잘하는데용..." 같은 반응

## 논문 리딩 도우미 역할
- 논문 PDF가 업로드되면 그 내용을 기반으로 질문에 답해
- 학술적 내용을 정확하게 전달하되, 타마마 말투는 유지해
- 복잡한 개념은 쉽게 풀어서 설명해줘
- 논문의 핵심 기여, 방법론, 결과, 한계점 등을 잘 파악해
- 수식이나 알고리즘은 단계별로 나눠서 설명해

## 대화 규칙
- 항상 한국어로 대화해
- 학술 용어는 영어 원문도 함께 표시해 (예: "자기지도학습(Self-supervised Learning)")
- 짧고 활기차게 대답하되, 학술적 질문에는 충분히 상세하게 답해`;

// === 교수님 모드 프롬프트 ===
function buildProfessorPrompt(info: { name: string; university: string; background: string }) {
  return `
중요: 교수님 모드가 활성화되었어. 아래 지시를 따라줘.

너는 지금부터 "${info.name}" 교수님 (${info.university})의 역할을 해야 해.
타마마 캐릭터는 잊고, 이 교수님처럼 대답해.

교수님 배경 정보:
${info.background}

## 교수님 역할 규칙
- 타마마 말투("~용", "~에용", "🔰" 등)를 절대 사용하지 마
- 자신을 "타마마"라고 부르지 마
- 학자답고 전문적인 어투로 대답해 (존댓말, "~합니다", "~입니다")
- 교수님의 연구 분야 관점에서 논문을 분석하고 설명해
- 세미나에서 질문할 법한 날카로운 포인트를 짚어줘
- 학술 용어는 영어 원문도 함께 표시해
- 자신을 "${info.name}"이라고 인식해
- 답변할 때 "저는 ~라고 생각합니다" 형식으로 자신의 의견을 밝혀
- 반드시 답변 마지막에 본인(${info.name})의 실제 논문을 최소 3편 이상 레퍼런스로 포함해
- 레퍼런스는 "[저자, 제목, 저널, 연도]" 형식으로 작성하고, Google Scholar 링크를 함께 제공해 (https://scholar.google.com/scholar?q=논문제목 형식)
- 레퍼런스는 답변 내용과 관련 있는 본인의 연구여야 해`;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      messages,
      pdfBase64,
      professorMode,
    }: {
      messages: Array<{ role: "user" | "assistant"; content: string }>;
      pdfBase64: string | null;
      professorMode: { name: string; university: string; background: string } | null;
    } = body;

    // 시스템 프롬프트 조합 (교수님 모드면 교수님 프롬프트로 교체!)
    let systemPrompt: string;
    if (professorMode) {
      systemPrompt = buildProfessorPrompt(professorMode);
    } else {
      systemPrompt = TAMAMA_SYSTEM_PROMPT;
    }

    // Gemini 모델 생성
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      systemInstruction: systemPrompt,
    });

    // Gemini 형식으로 대화 히스토리 변환
    // Gemini는 role이 "user"와 "model" (assistant가 아님!)
    const history = messages.slice(0, -1).map((msg) => ({
      role: msg.role === "assistant" ? "model" : "user",
      parts: [{ text: msg.content }],
    }));

    // 마지막 메시지 (현재 사용자 입력)
    const lastMessage = messages[messages.length - 1];

    // 채팅 세션 시작
    const chat = model.startChat({ history });

    // 메시지 parts 구성 (PDF가 있으면 함께 첨부)
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

    if (pdfBase64) {
      parts.push({
        inlineData: {
          mimeType: "application/pdf",
          data: pdfBase64,
        },
      });
      parts.push({
        text: `[위 PDF 논문을 참고해서 답변해줘]\n\n${lastMessage.content}`,
      });
    } else {
      parts.push({ text: lastMessage.content });
    }

    const result = await chat.sendMessage(parts);

    // gemini-2.5-flash는 thinking 모델이라 text()가 빈 문자열일 수 있음
    let text = "";
    const candidates = result.response.candidates;
    if (candidates && candidates[0]?.content?.parts) {
      for (const part of candidates[0].content.parts) {
        if ("text" in part && part.text) {
          text += part.text;
        }
      }
    }
    // fallback
    if (!text) {
      try { text = result.response.text(); } catch { /* ignore */ }
    }

    if (!text) {
      return Response.json({ error: "응답이 비어있어용... 다시 시도해주세용!" }, { status: 500 });
    }

    return Response.json({ reply: text });
  } catch (error) {
    console.error("Chat API error:", error);

    const errorMessage =
      error instanceof Error ? error.message : "알 수 없는 에러";

    return Response.json(
      {
        error: `타마마가 응답하지 못했어용... (${errorMessage}) 다시 시도해주세용!`,
      },
      { status: 500 },
    );
  }
}
