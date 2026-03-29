import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextRequest } from "next/server";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export async function POST(request: NextRequest) {
  try {
    const { name, university, mode } = await request.json();

    // === "search" 모드: 후보 리스트 반환 ===
    if (mode === "search") {
      if (!name) {
        return Response.json({ error: "이름을 입력해주세용!" }, { status: 400 });
      }

      const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
      const result = await model.generateContent(
        `"${name}" professor at "${university || "any university"}"를 검색하려고 해.

이 이름과 비슷한 실제 교수/연구자 후보를 최대 3명 찾아줘.
각 후보에 대해 다음 JSON 배열 형식으로만 응답해줘 (다른 텍스트 없이):

[
  {
    "name": "영어 이름",
    "affiliation": "소속 (영어)",
    "field": "주요 연구 분야 키워드 2-3개 (영어)",
    "citations": "대략적인 인용 수 (예: h-index 30+) 또는 unknown"
  }
]

만약 정확한 정보를 모르겠으면, 입력된 이름과 대학 정보를 기반으로 가장 가능성 있는 후보를 만들어줘.
반드시 JSON 배열만 응답해.`,
      );

      const text = result.response.text();
      // JSON 추출
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const candidates = JSON.parse(jsonMatch[0]);
        return Response.json({ candidates });
      }
      return Response.json({ candidates: [{ name, affiliation: university, field: "Unknown", citations: "unknown" }] });
    }

    // === "detail" 모드: 선택된 교수님의 상세 배경 ===
    if (!name || !university) {
      return Response.json({ error: "이름과 대학을 모두 입력해주세용!" }, { status: 400 });
    }

    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const result = await model.generateContent(
      `"${name}" 교수님 (${university})의 연구 배경을 간략히 설명해줘.

포함할 내용:
1. 주요 연구 분야 (키워드 나열)
2. 대표적인 연구 업적이나 기여
3. 연구 스타일이나 학문적 관점

3-5문장으로 작성해줘. 한국어로 답해줘.
만약 이 교수님에 대한 정보가 확실하지 않다면, "해당 교수님의 구체적인 정보를 확인하기 어렵습니다. 직접 연구 분야를 입력해주시면 더 정확한 분석이 가능합니다."라고 답해줘.`,
    );

    return Response.json({ background: result.response.text(), source: "gemini" });
  } catch (error) {
    console.error("Scholar API error:", error);
    return Response.json(
      { error: "교수님 정보를 검색하는 중 에러가 발생했어용..." },
      { status: 500 },
    );
  }
}
