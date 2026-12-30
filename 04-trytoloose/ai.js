const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const FILES = "abcdefgh";

const SEARCH_TIME_MS = 350;

function squareAt(row, col) {
  return `${FILES[col]}${8 - row}`;
}

function timeIsUp(budget) {
  return Date.now() >= budget.until;
}

function mateMoves(chess) {
  return chess.moves({ verbose: true }).filter((m) => m.san.endsWith("#"));
}

function countWhiteMateInTwoTurns(chess, budget) {
  let firstMoves = 0;
  let lines = 0;

  for (const whiteMove of chess.moves({ verbose: true })) {
    if (timeIsUp(budget)) break;
    chess.move(whiteMove);

    if (!chess.isGameOver()) {
      let found = false;
      for (const blackReply of chess.moves({ verbose: true })) {
        if (timeIsUp(budget)) break;
        chess.move(blackReply);
        if (!chess.isCheck() && !chess.isDraw()) {
          const mates = mateMoves(chess).length;
          if (mates > 0) {
            lines += mates;
            found = true;
          }
        }
        chess.undo();
      }
      if (found) firstMoves += 1;
    }

    chess.undo();
  }

  return { firstMoves, lines };
}

function whiteOpportunityAfter(chess, blackMove) {
  chess.move(blackMove);
  const board = chess.board();

  let attackedScore = 0;
  let threatPenalty = 0;
  let kingPos = null;

  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const piece = board[row][col];
      if (!piece) continue;
      const square = squareAt(row, col);

      if (piece.color === "b") {
        if (piece.type === "k") {
          kingPos = { row, col };
          continue;
        }
        const value = PIECE_VALUES[piece.type];
        if (chess.isAttacked(square, "w")) {
          attackedScore += value * 10;
          if (!chess.isAttacked(square, "b")) attackedScore += value * 25;
        }
      } else if (piece.type !== "k" && chess.isAttacked(square, "b")) {
        threatPenalty += PIECE_VALUES[piece.type] * 8;
      }
    }
  }

  let flightSquares = 0;
  if (kingPos) {
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const r = kingPos.row + dr;
        const c = kingPos.col + dc;
        if (r < 0 || r > 7 || c < 0 || c > 7) continue;
        const occupant = board[r][c];
        if (occupant && occupant.color === "b") continue;
        if (!chess.isAttacked(squareAt(r, c), "w")) flightSquares += 1;
      }
    }
  }

  let base = attackedScore - threatPenalty - flightSquares * 40;
  if (blackMove.captured) base -= PIECE_VALUES[blackMove.captured] * 100;
  if (blackMove.promotion) base -= PIECE_VALUES[blackMove.promotion] * 100;
  if (blackMove.flags.includes("k") || blackMove.flags.includes("q")) {
    base -= 300;
  }

  let bestScore = base;

  for (const whiteMove of chess.moves({ verbose: true })) {
    chess.move(whiteMove);
    let score = base;

    if (whiteMove.captured) {
      score += PIECE_VALUES[whiteMove.captured] * 100;
      if (!chess.isAttacked(whiteMove.to, "b")) {
        score += PIECE_VALUES[whiteMove.captured] * 50;
      }
    }

    if (whiteMove.promotion) {
      score += PIECE_VALUES[whiteMove.promotion] * 100;
    }

    if (chess.isCheckmate()) {
      score += 100000;
    } else if (chess.isCheck()) {
      score += 500 + Math.max(0, 30 - chess.moves().length) * 20;
    }

    bestScore = Math.max(bestScore, score);
    chess.undo();
  }

  chess.undo();
  return bestScore;
}

function pickRandom(list, random) {
  return list[Math.floor(random() * list.length)];
}

export function chooseSelfMatingMove(chess, random = Math.random) {
  const legalMoves = chess.moves({ verbose: true });
  if (legalMoves.length === 0) return null;

  const safeMoves = [];
  const nonMatingMoves = [];
  const immediateMates = [];

  for (const move of legalMoves) {
    chess.move(move);
    const avoidsMate = !chess.isCheckmate();
    const keepsWhiteSafe = avoidsMate && !chess.isCheck();
    const avoidsDraw = !chess.isDraw();
    const mates = keepsWhiteSafe && avoidsDraw ? mateMoves(chess).length : 0;
    chess.undo();

    if (avoidsMate) nonMatingMoves.push(move);
    if (!keepsWhiteSafe || !avoidsDraw) continue;
    safeMoves.push(move);
    if (mates > 0) immediateMates.push({ move, mates });
  }

  if (immediateMates.length > 0) {
    const most = Math.max(...immediateMates.map((entry) => entry.mates));
    const best = immediateMates.filter((entry) => entry.mates === most);
    return pickRandom(best, random).move;
  }

  const candidates = safeMoves.length > 0
    ? safeMoves
    : nonMatingMoves.length > 0
      ? nonMatingMoves
      : legalMoves;

  const searchMoves = [...candidates];
  for (let index = searchMoves.length - 1; index > 0; index -= 1) {
    const otherIndex = Math.floor(random() * (index + 1));
    [searchMoves[index], searchMoves[otherIndex]] =
      [searchMoves[otherIndex], searchMoves[index]];
  }

  const deadline = Date.now() + SEARCH_TIME_MS;
  const scored = [];

  for (let index = 0; index < searchMoves.length; index += 1) {
    const move = searchMoves[index];
    const remaining = searchMoves.length - index;
    const slice = Math.max(0, (deadline - Date.now()) / remaining);

    chess.move(move);
    const { firstMoves, lines } = countWhiteMateInTwoTurns(chess, {
      until: Date.now() + slice,
    });
    chess.undo();

    scored.push({
      move,
      firstMoves,
      lines,
      score: whiteOpportunityAfter(chess, move),
    });
  }

  scored.sort(
    (a, b) =>
      b.firstMoves - a.firstMoves ||
      b.lines - a.lines ||
      b.score - a.score,
  );

  const top = scored[0];
  const bestMoves = scored.filter(
    (entry) =>
      entry.firstMoves === top.firstMoves &&
      entry.lines === top.lines &&
      entry.score === top.score,
  );
  return pickRandom(bestMoves, random).move;
}
