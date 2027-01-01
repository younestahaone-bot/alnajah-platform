export interface ExamQuestion {
  id: string;
  question_text: string;
  options: string[];
  correct_index: number;
}

export interface ShuffledQuestion {
  id: string;
  origNum: number;
  question_text: string;
  options: string[];
  correct_index: number;
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildShuffledExamPaper(
  questions: ExamQuestion[],
  shuffleQuestions = true,
  shuffleOptions = true
): ShuffledQuestion[] {
  const indexed = questions.map((q, idx) => ({ ...q, origNum: idx + 1 }));
  const ordered = shuffleQuestions ? shuffleArray(indexed) : indexed;

  return ordered.map((q) => {
    const tagged = q.options.map((text, oi) => ({
      text,
      isCorrect: oi === q.correct_index,
    }));
    const finalOpts = shuffleOptions ? shuffleArray(tagged) : tagged;
    return {
      id: q.id,
      origNum: q.origNum,
      question_text: q.question_text,
      options: finalOpts.map((o) => o.text),
      correct_index: finalOpts.findIndex((o) => o.isCorrect),
    };
  });
}
