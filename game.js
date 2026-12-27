// Core game engine, physics, boosters, win/lose detection, and UI controller
(function (global) {
  const { PALETTE } = global.YarnPalette;
  const LEVELS = global.YarnLevels;

  const DIR_DELTA = {
    UP: [-1, 0],
    DOWN: [1, 0],
    LEFT: [0, -1],
    RIGHT: [0, 1],
  };

  const COMBO_WORDS = ['真棒', '太棒了', '绝佳', '超神'];
  const UNRAVEL_RATE = 1.18; // blocks per second (~0.85s per block, matches video speed)

  class YarnGame {
    constructor(canvas, uiHooks) {
      this.canvas = canvas;
      this.renderer = new global.YarnRenderer(canvas);
      this.audio = new global.YarnAudio();
      this.ui = uiHooks;

      this.currentLevelIdx = 4; // Start on Level 5 (Video 1 exact replica!) — Next goes to Level 6 Penguin!
      this.completedLevels = new Set();
      this.loadProgress();

      this.state = null;
      this.lastFrameTime = 0;
      this.running = false;
      this.rafId = null;

      this.bindInput();
      this.loadLevel(this.currentLevelIdx);
    }

    loadProgress() {
      try {
        const raw = localStorage.getItem('yarn_unravel_progress_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed.completed)) {
            this.completedLevels = new Set(parsed.completed);
          }
          if (typeof parsed.currentIdx === 'number' && parsed.currentIdx >= 0 && parsed.currentIdx < LEVELS.length) {
            this.currentLevelIdx = parsed.currentIdx;
          }
        }
      } catch (_) {}
    }

    saveProgress() {
      try {
        localStorage.setItem(
          'yarn_unravel_progress_v1',
          JSON.stringify({
            completed: Array.from(this.completedLevels),
            currentIdx: this.currentLevelIdx,
          })
        );
      } catch (_) {}
    }

    resize(w, h) {
      this.renderer.resize(w, h);
    }

    loadLevel(idx) {
      const safeIdx = ((idx % LEVELS.length) + LEVELS.length) % LEVELS.length;
      this.currentLevelIdx = safeIdx;
      const spec = LEVELS[safeIdx];

      // Deep-clone tapestry columns into runtime block objects
      const columns = spec.columns.map((col) =>
        col.map((color) => ({
          color,
          progress: 0,
          unravelingBy: null,
        }))
      );

      // Deep-clone board grid
      const grid = spec.grid.map((row) =>
        row.map((cell) => {
          if (cell.type === 'dispenser') {
            return {
              type: 'dispenser',
              dir: cell.dir,
              queue: [...cell.queue],
              ejectAnim: 0,
            };
          }
          if (cell.type === 'spool') {
            return {
              type: 'spool',
              color: cell.color,
              hidden: !!cell.hidden,
              active: false,
              popAnim: 0,
              shakeAnim: 0,
            };
          }
          return { ...cell };
        })
      );

      // Initialize 7 dock slots with level's locked/unlocked positions
      const lockedSet = new Set(spec.lockedPositions || [0, 6]);
      const slots = Array.from({ length: 7 }, (_, i) => ({
        locked: lockedSet.has(i),
        spool: null,
      }));

      this.state = {
        level: spec,
        columns,
        grid,
        slots,
        completingSpools: [],
        particles: [],
        scissorsAnim: null,
        comboBanner: null,
        comboCount: 0,
        maxCombo: 0,
        lastCompleteTime: -99,
        totalCompletedSpools: 0,
        boosters: {
          scissors: 3,
          grab: 2,
          hint: 3,
        },
        grabMode: false,
        hintCell: null,
        showTutorial: !!spec.tutorial,
        deadlockTimer: 0,
        status: 'playing', // 'playing' | 'won' | 'lost'
        startTime: performance.now(),
        elapsedSec: 0,
      };

      this.recomputeActive(true);
      this.saveProgress();
      this.ui.onLevelChange(spec, this.currentLevelIdx, LEVELS.length);
      this.ui.hideModals();
    }

    restartLevel() {
      this.loadLevel(this.currentLevelIdx);
    }

    nextLevel() {
      this.loadLevel((this.currentLevelIdx + 1) % LEVELS.length);
    }

    // BFS flood-fill from top edge (row -1) through empty cells to compute active spools
    recomputeActive(initial = false) {
      const { grid, level } = this.state;
      const rows = level.boardRows;
      const cols = level.boardCols;

      const emptyReach = Array.from({ length: rows }, () => Array(cols).fill(false));
      const queue = [];

      for (let c = 0; c < cols; c++) {
        if (grid[0][c].type === 'empty') {
          emptyReach[0][c] = true;
          queue.push([0, c]);
        }
      }

      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      let head = 0;
      while (head < queue.length) {
        const [r, c] = queue[head++];
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !emptyReach[nr][nc] && grid[nr][nc].type === 'empty') {
            emptyReach[nr][nc] = true;
            queue.push([nr, nc]);
          }
        }
      }

      let revealedAny = false;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cell = grid[r][c];
          if (cell.type !== 'spool') continue;
          let isActive = r === 0;
          if (!isActive) {
            for (const [dr, dc] of dirs) {
              const nr = r + dr;
              const nc = c + dc;
              if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && emptyReach[nr][nc]) {
                isActive = true;
                break;
              }
            }
          }
          if (isActive && !cell.active) {
            cell.active = true;
            if (!initial) {
              cell.popAnim = 1.0;
              if (cell.hidden) {
                cell.hidden = false;
                revealedAny = true;
                this.spawnCellBurst(r, c, cell.color, 12);
              }
            } else if (cell.hidden) {
              cell.hidden = false;
            }
          }
        }
      }

      if (revealedAny) {
        this.audio.playReveal();
        if (this.state.showTutorial && this.state.level.tutorial?.icon === 'mystery') {
          this.state.showTutorial = false;
        }
      }
    }

    // Check if any dispenser points to (r, c) and eject its next spool
    checkDispenserFor(r, c) {
      const { grid, level } = this.state;
      const rows = level.boardRows;
      const cols = level.boardCols;
      if (grid[r][c].type !== 'empty') return false;

      for (const [dirName, [dr, dc]] of Object.entries(DIR_DELTA)) {
        const srcR = r - dr;
        const srcC = c - dc;
        if (srcR >= 0 && srcR < rows && srcC >= 0 && srcC < cols) {
          const src = grid[srcR][srcC];
          if (src.type === 'dispenser' && src.dir === dirName && src.queue.length > 0) {
            const nextColor = src.queue.shift();
            src.ejectAnim = 1.0;
            grid[r][c] = {
              type: 'spool',
              color: nextColor,
              hidden: false,
              active: false,
              popAnim: 1.0,
              shakeAnim: 0,
            };
            this.audio.playDispenser();
            this.spawnCellBurst(r, c, nextColor, 7);
            if (this.state.showTutorial && this.state.level.tutorial?.icon === 'dispenser') {
              this.state.showTutorial = false;
            }
            return true;
          }
        }
      }
      return false;
    }

    getCellCenter(r, c) {
      const L = this.renderer.layout;
      if (!L) return { x: 200, y: 500 };
      return {
        x: L.boardX + c * (L.cellSize + L.gap) + L.cellSize / 2,
        y: L.boardY + r * (L.cellSize + L.gap) + L.cellSize / 2,
      };
    }

    spawnCellBurst(r, c, colorKey, count = 10) {
      const pos = this.getCellCenter(r, c);
      this.spawnBurst(pos.x, pos.y, colorKey, count);
    }

    spawnBurst(x, y, colorKey, count = 12, includeRing = true) {
      const pal = PALETTE[colorKey] || PALETTE.yellow;
      if (includeRing) {
        this.state.particles.push({
          x,
          y,
          vx: 0,
          vy: 0,
          size: 16,
          color: pal.light,
          shape: 'ring',
          age: 0,
          maxAge: 0.32,
          rot: 0,
          vrot: 0,
        });
      }
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const spd = 45 + Math.random() * 115;
        this.state.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 25,
          size: 4 + Math.random() * 4.5,
          color: i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? pal.light : pal.main,
          shape: i % 2 === 0 ? 'star' : 'dot',
          age: 0,
          maxAge: 0.38 + Math.random() * 0.28,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 8,
        });
      }
    }

    bindInput() {
      const onPointerDown = (e) => {
        e.preventDefault();
        this.audio.ensureContext();
        if (!this.state || this.state.status !== 'playing') return;

        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        this.handleTap(x, y);
      };

      this.canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
    }

    handleTap(x, y) {
      const L = this.renderer.layout;
      if (!L) return;

      // 1. Check bottom 3 booster buttons
      for (let i = 0; i < L.boosterRects.length; i++) {
        const r = L.boosterRects[i];
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
          if (i === 0) this.useScissors();
          else if (i === 1) this.toggleGrabMode();
          else if (i === 2) this.useHint();
          return;
        }
      }

      // 2. Check locked dock '解锁' slots
      for (let i = 0; i < L.slotRects.length; i++) {
        const sr = L.slotRects[i];
        if (x >= sr.x && x <= sr.x + sr.w && y >= sr.y && y <= sr.y + sr.h) {
          if (this.state.slots[i].locked) {
            this.unlockSlot(i);
            return;
          }
        }
      }

      // 3. Check board grid cells (forgiving hit-test for tall protruding 3D spools on touchscreens!)
      const { boardX, boardY, cellSize, gap } = L;
      const { boardRows, boardCols } = this.state.level;
      const step = cellSize + gap;
      const relX = x - boardX;
      const relY = y - boardY;
      if (relX >= -8 && relX <= boardCols * step + 8 && relY >= -cellSize * 0.48) {
        const c = Math.max(0, Math.min(boardCols - 1, Math.floor(relX / step)));
        let r = relY < 0 ? 0 : Math.floor(relY / step);
        if (r >= 0 && r < boardRows) {
          const cell = this.state.grid[r][c];
          // If user tapped the tall top flange of a standing spool protruding into the empty cell above it
          if (cell.type === 'empty' && r + 1 < boardRows) {
            const below = this.state.grid[r + 1][c];
            const fracInCell = (relY - r * step) / step;
            if (below.type === 'spool' && below.active && fracInCell >= 0.45) {
              r = r + 1;
            }
          }
          this.tapBoardCell(r, c);
        }
      }
    }

    unlockSlot(slotIdx) {
      const slot = this.state.slots[slotIdx];
      if (!slot || !slot.locked) return;
      slot.locked = false;
      this.state.deadlockTimer = 0;
      const sr = this.renderer.layout.slotRects[slotIdx];
      this.spawnBurst(sr.cx, sr.cy, 'cyan', 14);
      this.audio.playUnlock();
      this.ui.showToast('已解锁新槽位！');
    }

    unlockAnySlotForRevive() {
      const idx = this.state.slots.findIndex((s) => s.locked);
      if (idx === -1) return false;
      this.state.status = 'playing';
      this.ui.hideModals();
      this.unlockSlot(idx);
      return true;
    }

    tapBoardCell(r, c) {
      const cell = this.state.grid[r][c];
      if (cell.type !== 'spool') return;

      const usingGrab = this.state.grabMode && !cell.active;
      if (!cell.active && !usingGrab) {
        cell.shakeAnim = 1.0;
        this.audio.playBlocked();
        return;
      }

      // Find leftmost unlocked empty dock slot
      const slotIdx = this.state.slots.findIndex((s) => !s.locked && !s.spool);
      if (slotIdx === -1) {
        cell.shakeAnim = 1.0;
        this.audio.playBlocked();
        this.ui.showToast('槽位已满！可解锁新槽位或使用「一剪没」');
        return;
      }

      if (usingGrab) {
        this.state.boosters.grab = Math.max(0, this.state.boosters.grab - 1);
        this.state.grabMode = false;
        this.ui.showToast('随心选成功拾取！');
      }

      if (cell.hidden) {
        cell.hidden = false;
        this.spawnCellBurst(r, c, cell.color, 10);
      }

      const color = cell.color;
      const from = this.getCellCenter(r, c);
      const to = this.renderer.layout.slotRects[slotIdx];

      this.state.grid[r][c] = { type: 'empty' };
      this.state.hintCell = null;
      this.state.deadlockTimer = 0;

      this.state.slots[slotIdx].spool = {
        color,
        unitsFilled: 0,
        unitsClaimed: 0,
        displayFill: 0,
        activeStreams: 0,
        state: 'flying_in',
        fly: {
          fromX: from.x,
          fromY: from.y,
          toX: to.cx,
          toY: to.cy - 6,
          t: 0,
          duration: 0.22,
        },
      };

      this.audio.playPick();
      this.checkDispenserFor(r, c);
      this.recomputeActive(false);
    }

    // BOOSTER 1: 一剪没 — Snips the remaining needed blocks for a dock spool anywhere in tapestry (100% conserved!)
    useScissors(fromRevive = false) {
      if (this.state.boosters.scissors <= 0) {
        this.state.boosters.scissors = 1;
        this.audio.playUnlock();
        this.ui.showToast('已免费补充 1 次「一剪没」！再点一次使用');
        return false;
      }

      // Find best target spool in dock (prefer idle spool with highest fill, or leftmost idle/flying)
      let targetIdx = -1;
      let bestScore = -1;
      for (let i = 0; i < this.state.slots.length; i++) {
        const sp = this.state.slots[i].spool;
        if (!sp) continue;
        const score = (sp.state === 'idle' ? 10 : 0) + sp.unitsFilled * 3 - i * 0.1;
        if (score > bestScore) {
          bestScore = score;
          targetIdx = i;
        }
      }

      if (targetIdx === -1) {
        this.audio.playBlocked();
        this.ui.showToast('请先放入一个线团到槽位，再用「一剪没」秒收！');
        return false;
      }

      if (fromRevive) {
        this.state.status = 'playing';
        this.ui.hideModals();
      }

      const sp = this.state.slots[targetIdx].spool;
      const color = sp.color;
      this.state.boosters.scissors--;
      this.state.deadlockTimer = 0;
      this.state.hintCell = null;

      // 1. Instantly finish any blocks currently unraveling into targetIdx
      const L = this.renderer.layout;
      for (let c = 0; c < this.state.columns.length; c++) {
        const col = this.state.columns[c];
        if (col.length > 0 && col[0].unravelingBy === targetIdx) {
          col.shift();
          sp.unitsFilled += 1;
          if (L) {
            this.spawnBurst(L.loomX + (c + 0.5) * L.blockW, L.loomBottomY - 12, color, 8, false);
          }
        }
      }

      // 2. Snip remaining needed blocks of `color` from anywhere in the tapestry (bottom-most first!)
      let need = Math.max(0, 3 - sp.unitsFilled);
      const maxH = Math.max(0, ...this.state.columns.map((col) => col.length));
      for (let row = 0; row < maxH && need > 0; row++) {
        for (let c = 0; c < this.state.columns.length && need > 0; c++) {
          const col = this.state.columns[c];
          if (row < col.length && col[row].color === color && col[row].unravelingBy === null) {
            col.splice(row, 1);
            sp.unitsFilled += 1;
            need--;
            if (L) {
              const py = Math.max(24, L.loomBottomY - (row + 0.5) * L.blockH);
              this.spawnBurst(L.loomX + (c + 0.5) * L.blockW, py, color, 10, false);
            }
          }
        }
      }

      // 3. Play scissors animation + complete the spool!
      this.state.scissorsAnim = { t: 0, duration: 0.52 };
      this.audio.playSnip();
      this.completeDockSpool(targetIdx);
      this.ui.showToast('一剪没！瞬间收满线团！');
      return true;
    }

    // BOOSTER 2: 随心选 — Pick any blocked spool on the board
    toggleGrabMode() {
      if (this.state.grabMode) {
        this.state.grabMode = false;
        return;
      }
      if (this.state.boosters.grab <= 0) {
        this.state.boosters.grab = 1;
        this.audio.playUnlock();
        this.ui.showToast('已免费补充 1 次「随心选」！再点一次开启');
        return;
      }
      this.state.grabMode = true;
      this.audio.playPick();
      this.ui.showToast('随心选已开启：点击棋盘上任意线团直接拾取！');
    }

    // BOOSTER 3: 智能提示 — Highlight optimal active spool to tap next
    useHint() {
      if (this.state.boosters.hint <= 0) {
        this.state.boosters.hint = 1;
        this.audio.playUnlock();
        this.ui.showToast('已免费补充 1 次「智能提示」！再点一次使用');
        return;
      }

      const { grid, level, columns, slots } = this.state;
      const bottomCounts = {};
      const secondCounts = {};
      for (const col of columns) {
        if (col.length > 0 && col[0].unravelingBy === null) {
          bottomCounts[col[0].color] = (bottomCounts[col[0].color] || 0) + 1;
        }
        if (col.length > 1) {
          secondCounts[col[1].color] = (secondCounts[col[1].color] || 0) + 1;
        }
      }

      const dockPartialColors = new Set();
      for (const s of slots) {
        if (s.spool && s.spool.unitsFilled > 0) dockPartialColors.add(s.spool.color);
      }

      let bestCell = null;
      let bestScore = -999;

      for (let r = 0; r < level.boardRows; r++) {
        for (let c = 0; c < level.boardCols; c++) {
          const cell = grid[r][c];
          if (cell.type !== 'spool' || !cell.active) continue;
          const col = cell.color;
          let sc = (bottomCounts[col] || 0) * 12 + (secondCounts[col] || 0) * 2.5;
          if (dockPartialColors.has(col)) sc -= 1.5; // prefer colors not already partially sitting
          // Slight bonus if removing this cell uncovers adjacent hidden/blocked matching spools
          const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
          for (const [dr, dc] of dirs) {
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < level.boardRows && nc >= 0 && nc < level.boardCols) {
              const nb = grid[nr][nc];
              if (nb.type === 'spool' && !nb.active && (bottomCounts[nb.color] || 0) > 0) {
                sc += 4.5;
              }
            }
          }
          if (sc > bestScore) {
            bestScore = sc;
            bestCell = { r, c };
          }
        }
      }

      if (bestCell) {
        this.state.boosters.hint--;
        this.state.hintCell = bestCell;
        this.audio.playReveal();
        this.ui.showToast('已用金圈标出最佳线团！');
      } else {
        this.audio.playBlocked();
      }
    }

    completeDockSpool(slotIdx) {
      const slot = this.state.slots[slotIdx];
      if (!slot || !slot.spool) return;
      const sp = slot.spool;
      const sr = this.renderer.layout ? this.renderer.layout.slotRects[slotIdx] : { cx: 200, cy: 360 };

      this.state.completingSpools.push({
        color: sp.color,
        x: sr.cx,
        y: sr.cy - 6,
        t: 0,
        duration: 0.38,
      });

      slot.spool = null;
      this.state.totalCompletedSpools += 1;

      const now = performance.now() / 1000;
      if (now - this.state.lastCompleteTime < 4.2) {
        this.state.comboCount += 1;
      } else {
        this.state.comboCount = 1;
      }
      this.state.lastCompleteTime = now;
      this.state.maxCombo = Math.max(this.state.maxCombo, this.state.comboCount);

      this.audio.playSpoolComplete(this.state.comboCount);
      this.spawnBurst(sr.cx, sr.cy - 10, sp.color, 16, true);

      if (this.state.comboCount >= 2) {
        const wordIdx = Math.min(COMBO_WORDS.length - 1, this.state.comboCount - 2);
        this.state.comboBanner = {
          text: COMBO_WORDS[wordIdx],
          age: 0,
          duration: 1.05,
        };
      }
    }

    start() {
      if (this.running) return;
      this.running = true;
      this.lastFrameTime = performance.now();
      const loop = (now) => {
        if (!this.running) return;
        const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
        this.lastFrameTime = now;
        this.update(dt, now / 1000);
        this.renderer.render(this.state, now / 1000);
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    update(dt, nowSec) {
      const st = this.state;
      if (!st) return;

      // 1. Update particles always (so confetti keeps sparkling on win!)
      for (let i = st.particles.length - 1; i >= 0; i--) {
        const p = st.particles[i];
        p.age += dt;
        if (p.age >= p.maxAge) {
          st.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 220 * dt;
        p.rot += (p.vrot || 0) * dt;
      }

      // 2. Update completing spools & combo banner & scissors anim
      for (let i = st.completingSpools.length - 1; i >= 0; i--) {
        st.completingSpools[i].t += dt;
        if (st.completingSpools[i].t >= st.completingSpools[i].duration) {
          st.completingSpools.splice(i, 1);
        }
      }
      if (st.comboBanner) {
        st.comboBanner.age += dt;
        if (st.comboBanner.age >= st.comboBanner.duration) st.comboBanner = null;
      }
      if (st.scissorsAnim) {
        st.scissorsAnim.t += dt;
        if (st.scissorsAnim.t >= st.scissorsAnim.duration) st.scissorsAnim = null;
      }

      // 3. Decay board cell animations
      for (const row of st.grid) {
        for (const cell of row) {
          if (cell.popAnim > 0) cell.popAnim = Math.max(0, cell.popAnim - dt * 3.8);
          if (cell.shakeAnim > 0) cell.shakeAnim = Math.max(0, cell.shakeAnim - dt * 3.4);
          if (cell.ejectAnim > 0) cell.ejectAnim = Math.max(0, cell.ejectAnim - dt * 3.6);
        }
      }

      if (st.status !== 'playing') return;

      // 4. Advance flying spools into dock
      for (const slot of st.slots) {
        const sp = slot.spool;
        if (sp && sp.state === 'flying_in' && sp.fly) {
          sp.fly.t += dt;
          if (sp.fly.t >= sp.fly.duration) {
            sp.state = 'idle';
            sp.fly = null;
          }
        }
      }

      // 5. Assign exposed bottom tapestry blocks to matching idle dock spools!
      for (let c = 0; c < st.columns.length; c++) {
        const col = st.columns[c];
        if (col.length === 0) continue;
        const blk = col[0];
        if (blk.unravelingBy !== null) continue;

        let bestSlotIdx = -1;
        let bestFill = -1;
        for (let i = 0; i < st.slots.length; i++) {
          const sp = st.slots[i].spool;
          if (sp && sp.state === 'idle' && sp.color === blk.color && sp.unitsClaimed < 3) {
            if (sp.unitsFilled > bestFill) {
              bestFill = sp.unitsFilled;
              bestSlotIdx = i;
            }
          }
        }
        if (bestSlotIdx !== -1) {
          blk.unravelingBy = bestSlotIdx;
          st.slots[bestSlotIdx].spool.unitsClaimed += 1;
        }
      }

      // 6. Advance unraveling on all active bottom blocks
      let totalActiveStreams = 0;
      const L = this.renderer.layout;
      for (const slot of st.slots) {
        if (slot.spool) {
          slot.spool.activeStreams = 0;
          slot.spool.displayFill = slot.spool.unitsFilled;
        }
      }

      for (let c = 0; c < st.columns.length; c++) {
        const col = st.columns[c];
        if (col.length === 0) continue;
        const blk = col[0];
        if (blk.unravelingBy === null) continue;

        const slotIdx = blk.unravelingBy;
        const slot = st.slots[slotIdx];
        const sp = slot ? slot.spool : null;
        if (!sp) {
          blk.unravelingBy = null;
          continue;
        }

        totalActiveStreams++;
        sp.activeStreams++;
        blk.progress += dt * UNRAVEL_RATE;

        // Rhythmic wool stitch tick & sparkle dust
        const fillRatio = (sp.unitsFilled + blk.progress) / 3;
        this.audio.playStitchTick(fillRatio);
        if (L && Math.random() < dt * 10) {
          const pal = PALETTE[blk.color] || PALETTE.red;
          st.particles.push({
            x: L.loomX + (c + 0.2 + Math.random() * 0.6) * L.blockW,
            y: L.loomBottomY + 2,
            vx: (Math.random() - 0.5) * 40,
            vy: 15 + Math.random() * 35,
            size: 2.5 + Math.random() * 2,
            color: pal.light,
            shape: 'dot',
            age: 0,
            maxAge: 0.25,
            rot: 0,
            vrot: 0,
          });
        }

        if (blk.progress >= 1.0) {
          col.shift();
          sp.unitsFilled += 1;
          sp.displayFill = sp.unitsFilled;
          if (sp.unitsFilled >= 3) {
            this.completeDockSpool(slotIdx);
          } else {
            this.audio.playBlockDone(sp.unitsFilled);
          }
        } else {
          sp.displayFill = Math.min(3, sp.displayFill + blk.progress);
        }
      }

      // 7. Check Victory!
      const blocksLeft = st.columns.reduce((sum, col) => sum + col.length, 0);
      const anySpoolInDock = st.slots.some((s) => !!s.spool);
      if (blocksLeft === 0 && !anySpoolInDock && st.completingSpools.length === 0) {
        st.status = 'won';
        st.elapsedSec = Math.max(1, Math.round((performance.now() - st.startTime) / 1000));
        this.completedLevels.add(st.level.id);
        this.saveProgress();
        this.audio.playWin();
        // Confetti burst!
        if (L) {
          const confettiColors = ['red', 'cyan', 'yellow', 'green', 'orange', 'purple', 'pink'];
          for (let i = 0; i < 6; i++) {
            this.spawnBurst(
              L.W * (0.18 + i * 0.13),
              L.H * (0.25 + (i % 2) * 0.12),
              confettiColors[i % confettiColors.length],
              14,
              false
            );
          }
        }
        this.ui.showWinModal({
          level: st.level,
          elapsedSec: st.elapsedSec,
          maxCombo: st.maxCombo,
          hasNext: this.currentLevelIdx < LEVELS.length - 1,
        });
        return;
      }

      // 8. Check Deadlock / Game Over!
      const emptyUnlocked = st.slots.filter((s) => !s.locked && !s.spool).length;
      const anyFlying = st.slots.some((s) => s.spool && s.spool.state === 'flying_in');
      const canMatchNow = st.columns.some((col) => {
        if (col.length === 0) return false;
        const bc = col[0].color;
        return st.slots.some((s) => s.spool && s.spool.color === bc && s.spool.unitsClaimed < 3);
      });

      if (emptyUnlocked === 0 && !anyFlying && totalActiveStreams === 0 && st.completingSpools.length === 0 && !canMatchNow) {
        st.deadlockTimer += dt;
        if (st.deadlockTimer >= 0.72) {
          st.status = 'lost';
          this.audio.playLose();
          const hasLockedSlots = st.slots.some((s) => s.locked);
          this.ui.showLoseModal({
            hasLockedSlots,
            scissorsLeft: st.boosters.scissors,
          });
        }
      } else {
        st.deadlockTimer = 0;
      }
    }
  }

  global.YarnGame = YarnGame;
})(typeof window !== 'undefined' ? window : globalThis);
