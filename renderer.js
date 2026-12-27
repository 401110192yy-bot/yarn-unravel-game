// High-DPI Canvas 2D renderer replicating the knit-yarn puzzle visual style 1:1
(function (global) {
  const { PALETTE } = global.YarnPalette;

  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  class YarnRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.width = 420;
      this.height = 780;
      this.stitchCache = new Map();
      this.layout = null;
    }

    resize(cssW, cssH) {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.width = cssW;
      this.height = cssH;
      this.canvas.width = Math.round(cssW * this.dpr);
      this.canvas.height = Math.round(cssH * this.dpr);
      this.stitchCache.clear();
    }

    // Compute responsive mobile-first layout so bottom board & standing spools stay big and crystal clear
    // even on shorter mobile browser viewports (e.g. 390x660 with Safari/WeChat bars)
    computeLayout(state) {
      const W = this.width;
      const H = this.height;
      const level = state.level;
      const numCols = level.columns.length;
      const hasTutorial = state.showTutorial && !!level.tutorial;
      const isWideArt = numCols >= 7;

      // 1. Compact bottom booster bar so board gets maximum space on phones
      const btnH = Math.max(48, Math.min(56, Math.round(H * 0.072)));
      const bottomBarH = btnH + Math.max(14, Math.min(20, Math.round(H * 0.024)));

      // 2. Dock 7-slot row (nearly edge-to-edge on narrow phones)
      const totalSlots = 7;
      const dockPadX = Math.max(10, Math.round(W * 0.028));
      const dockGap = Math.max(4, Math.round(W * 0.012));
      const slotSize = Math.floor(Math.min(50, (W - dockPadX * 2 - dockGap * (totalSlots - 1)) / totalSlots));
      const dockTotalW = slotSize * totalSlots + dockGap * (totalSlots - 1);
      const dockStartX = (W - dockTotalW) / 2;
      const dockProgressSpace = 24; // 3-segment bar + % label below slot

      // 3. Prioritize full-width, large, easily readable board cells on mobile!
      const boardPadX = Math.max(10, Math.round(W * 0.028));
      const boardAvailW = W - boardPadX * 2;
      const gap = level.boardCols >= 8 ? 2.5 : level.boardCols >= 6 ? 3.5 : 5;
      const maxCellCap = level.boardCols <= 5 ? 68 : level.boardCols <= 7 ? 56 : 48;
      const idealCellByW = Math.floor(Math.min(maxCellCap, (boardAvailW - gap * (level.boardCols - 1)) / level.boardCols));
      const idealBoardH = idealCellByW * level.boardRows + gap * (level.boardRows - 1);

      // Minimum loom height so the knit tapestry / penguin always looks great
      const minLoomH = hasTutorial
        ? Math.max(155, H * 0.23)
        : isWideArt
          ? Math.max(195, H * 0.305)
          : Math.max(175, H * 0.27);
      const tutReserve = hasTutorial ? Math.min(72, Math.max(58, H * 0.088)) : 0;
      const dockZoneH = slotSize + dockProgressSpace + 14;
      const boardPadV = 18;

      // Maximum vertical room available for the board while preserving minLoomH
      const maxBoardAvailH = H - bottomBarH - minLoomH - tutReserve - dockZoneH - boardPadV;
      let cellSize = idealCellByW;
      if (idealBoardH > maxBoardAvailH) {
        const cellByH = Math.floor((Math.max(170, maxBoardAvailH) - gap * (level.boardRows - 1)) / level.boardRows);
        cellSize = Math.max(26, Math.min(idealCellByW, cellByH));
      }

      const boardW = cellSize * level.boardCols + gap * (level.boardCols - 1);
      const boardH = cellSize * level.boardRows + gap * (level.boardRows - 1);
      const boardX = (W - boardW) / 2;

      // Distribute leftover vertical space nicely between loom and gentle breathing room
      const totalUsedWithoutExtraLoom = minLoomH + tutReserve + dockZoneH + boardH + boardPadV + bottomBarH;
      const extraH = Math.max(0, H - totalUsedWithoutExtraLoom);

      const loomBottomY = minLoomH + extraH * (isWideArt ? 0.68 : 0.45);
      const dockY = loomBottomY + tutReserve + (hasTutorial ? 10 : Math.max(10, Math.min(20, extraH * 0.14 + 10)));
      const horizonY = dockY + slotSize + dockProgressSpace + 3;
      const boardAvailTop = horizonY + 12;
      const boardAvailBottom = H - bottomBarH - 8;
      const boardY = boardAvailTop + Math.max(2, (boardAvailBottom - boardAvailTop - boardH) * 0.42);

      // Loom dimensions
      const railW = Math.max(7, Math.min(11, W * 0.023));
      let loomInnerW;
      if (numCols <= 3) {
        loomInnerW = Math.min(W * 0.39, 172);
      } else if (numCols <= 7) {
        loomInnerW = Math.min(W * 0.70, 308);
      } else {
        loomInnerW = Math.min(W * 0.78, 344);
      }
      const blockW = loomInnerW / numCols;
      // Scale knit block height gracefully if loom height is tighter on short mobile screens
      const rawBlockH = numCols <= 3 ? blockW * 0.86 : blockW * 1.02;
      const maxFitBlockH = isWideArt ? (loomBottomY / 10.6) : rawBlockH;
      const blockH = Math.max(blockW * 0.76, Math.min(rawBlockH, maxFitBlockH));
      const loomX = (W - loomInnerW) / 2;

      const slotRects = [];
      for (let i = 0; i < totalSlots; i++) {
        slotRects.push({
          x: dockStartX + i * (slotSize + dockGap),
          y: dockY,
          w: slotSize,
          h: slotSize,
          cx: dockStartX + i * (slotSize + dockGap) + slotSize / 2,
          cy: dockY + slotSize / 2,
        });
      }

      // Tutorial banner rect (between loom and dock)
      const tutW = Math.min(W * 0.64, 248);
      const tutH = Math.min(68, Math.max(52, (dockY - loomBottomY) * 0.80));
      const tutRect = {
        x: (W - tutW) / 2,
        y: loomBottomY + (dockY - loomBottomY - tutH) * 0.48,
        w: tutW,
        h: tutH,
      };

      // Bottom 3 booster buttons
      const btnW = Math.min(108, (W - 44) / 3);
      const btnGap = Math.min(16, (W - btnW * 3 - 24) / 2);
      const btnTotalW = btnW * 3 + btnGap * 2;
      const btnStartX = (W - btnTotalW) / 2;
      const btnY = H - bottomBarH + (bottomBarH - btnH) * 0.35;
      const boosterRects = [0, 1, 2].map((i) => ({
        x: btnStartX + i * (btnW + btnGap),
        y: btnY,
        w: btnW,
        h: btnH,
      }));

      this.layout = {
        W,
        H,
        topBarReserve: 0,
        loomX,
        loomInnerW,
        loomBottomY,
        railW,
        blockW,
        blockH,
        numCols,
        horizonY,
        slotRects,
        slotSize,
        boardX,
        boardY,
        boardW,
        boardH,
        cellSize,
        gap,
        tutRect,
        boosterRects,
      };
      return this.layout;
    }

    // Pre-render an authentic knitted V-stitch block onto an offscreen canvas
    getStitchTile(colorKey, blockW, blockH, numCols) {
      const wales = numCols <= 3 ? 6 : numCols <= 7 ? 4 : 3;
      const rows = numCols <= 3 ? 5 : 4;
      const key = `${colorKey}_${Math.round(blockW)}_${Math.round(blockH)}_${wales}_${rows}`;
      if (this.stitchCache.has(key)) return this.stitchCache.get(key);

      const scale = this.dpr;
      const cw = Math.max(2, Math.ceil(blockW * scale));
      const ch = Math.max(2, Math.ceil(blockH * scale));
      const off = document.createElement('canvas');
      off.width = cw;
      off.height = ch;
      const c = off.getContext('2d');
      c.scale(scale, scale);

      const pal = PALETTE[colorKey] || PALETTE.red;

      // Deep knit base backing
      c.fillStyle = pal.deep;
      c.fillRect(0, 0, blockW, blockH);

      const waleW = blockW / wales;
      const rowH = blockH / rows;

      // Subtle vertical wale groove gradient
      for (let w = 0; w < wales; w++) {
        const wx = w * waleW;
        const g = c.createLinearGradient(wx, 0, wx + waleW, 0);
        g.addColorStop(0, pal.deep);
        g.addColorStop(0.5, pal.dark);
        g.addColorStop(1, pal.deep);
        c.fillStyle = g;
        c.fillRect(wx, 0, waleW, blockH);
      }

      // Draw V-shaped knit stitches stacked vertically in each wale
      const strokeW = Math.max(1.4, waleW * 0.34);
      c.lineCap = 'round';
      c.lineJoin = 'round';

      for (let r = -1; r <= rows; r++) {
        const yTop = r * rowH;
        const yBot = yTop + rowH * 0.92;
        for (let w = 0; w < wales; w++) {
          const xL = w * waleW + waleW * 0.17;
          const xM = w * waleW + waleW * 0.5;
          const xR = w * waleW + waleW * 0.83;

          // Subtle drop shadow under stitch
          c.strokeStyle = pal.deep;
          c.lineWidth = strokeW + 0.9;
          c.beginPath();
          c.moveTo(xL, yTop + 1.1);
          c.lineTo(xM, yBot + 1.1);
          c.lineTo(xR, yTop + 1.1);
          c.stroke();

          // Right leg of V (slightly shaded)
          c.strokeStyle = pal.dark;
          c.lineWidth = strokeW;
          c.beginPath();
          c.moveTo(xR, yTop + 0.3);
          c.lineTo(xM + 0.3, yBot);
          c.stroke();

          c.strokeStyle = pal.main;
          c.lineWidth = strokeW * 0.78;
          c.beginPath();
          c.moveTo(xR - 0.2, yTop + 0.3);
          c.lineTo(xM + 0.2, yBot - 0.3);
          c.stroke();

          // Left leg of V (bright catching light)
          c.strokeStyle = pal.main;
          c.lineWidth = strokeW;
          c.beginPath();
          c.moveTo(xL, yTop + 0.3);
          c.lineTo(xM - 0.2, yBot);
          c.stroke();

          // Specular wool fiber glint along upper-left strand
          c.strokeStyle = pal.light;
          c.lineWidth = Math.max(0.8, strokeW * 0.35);
          c.beginPath();
          c.moveTo(xL + 0.2, yTop + 0.5);
          c.lineTo(xM - waleW * 0.12, yBot - rowH * 0.32);
          c.stroke();
        }
      }

      // Subtle outer micro-highlight on top & shadow on bottom for crisp block tactile definition
      c.fillStyle = 'rgba(255,255,255,0.06)';
      c.fillRect(0, 0, blockW, 1.2);
      c.fillStyle = 'rgba(0,0,0,0.09)';
      c.fillRect(0, blockH - 1.2, blockW, 1.2);

      this.stitchCache.set(key, off);
      return off;
    }

    render(state, nowSec) {
      const ctx = this.ctx;
      const L = this.computeLayout(state);
      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // 1. Background split (periwinkle sky + cozy dark indigo lower floor)
      this.drawBackground(ctx, L, state);

      // 2. Knitted Tapestry & Wooden Loom Frame
      this.drawLoomAndTapestry(ctx, L, state, nowSec);

      // 3. Tutorial Card (if active on this level)
      if (state.showTutorial && state.level.tutorial) {
        this.drawTutorialCard(ctx, L, state.level.tutorial, nowSec);
      }

      // 4. Spool Board Grid (tiles, walls, dispensers, flat & standing 3D spools)
      this.drawBoard(ctx, L, state, nowSec);

      // 5. Dock Slots Row (locked '解锁', empty, danger '⚠️', wound spools, 3-segment progress bars)
      this.drawDock(ctx, L, state, nowSec);

      // 6. Active Unraveling Wavy Yarn Strands (drawn ABOVE dock & tapestry bottom!)
      this.drawYarnStrands(ctx, L, state, nowSec);

      // 7. Flying Spools in Transit (parabolic hop from grid -> dock)
      this.drawFlyingSpools(ctx, L, state);

      // 8. Completing Spools (bounce up & sparkle out)
      this.drawCompletingSpools(ctx, L, state);

      // 9. Scissors Snip Animation (一剪没)
      if (state.scissorsAnim) {
        this.drawScissorsAnim(ctx, L, state.scissorsAnim);
      }

      // 10. Particles & Sparkles
      this.drawParticles(ctx, state.particles);

      // 11. Combo Callout Banner ("真棒" / "太棒了" / "绝佳"!)
      if (state.comboBanner) {
        this.drawComboBanner(ctx, L, state.comboBanner);
      }

      // 12. Bottom Booster Toolbar (一剪没 / 随心选 / 智能提示)
      this.drawBoosterBar(ctx, L, state, nowSec);

      // 13. Version watermark bottom right (matching V13.11.8 aesthetic!)
      ctx.fillStyle = 'rgba(255,255,255,0.48)';
      ctx.font = '600 11px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('V1.0.8', L.W - 10, L.H - 6);

      ctx.restore();
    }

    drawBackground(ctx, L, state) {
      // Top sky area
      const topGrad = ctx.createLinearGradient(0, 0, 0, L.horizonY);
      topGrad.addColorStop(0, '#9DB4F6');
      topGrad.addColorStop(1, '#93AAEE');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, L.W, L.horizonY + 2);

      // Bottom deep indigo-navy area
      const botGrad = ctx.createLinearGradient(0, L.horizonY, 0, L.H);
      botGrad.addColorStop(0, '#3D3861');
      botGrad.addColorStop(1, '#312C50');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, L.horizonY, L.W, L.H - L.horizonY);

      // Open top-corridor sky dip right above the playable board top row (matches Video 1 & 2!)
      const level = state.level;
      let firstOpenC = 0;
      let lastOpenC = level.boardCols - 1;
      while (firstOpenC < level.boardCols && level.grid[0][firstOpenC].type === 'wall') firstOpenC++;
      while (lastOpenC >= 0 && level.grid[0][lastOpenC].type === 'wall') lastOpenC--;

      if (firstOpenC <= lastOpenC) {
        const openX = L.boardX + firstOpenC * (L.cellSize + L.gap) - 4;
        const openRight = L.boardX + (lastOpenC + 1) * L.cellSize + lastOpenC * L.gap + 4;
        const dipH = Math.max(0, L.boardY - L.horizonY + 12);
        if (dipH > 0) {
          ctx.fillStyle = '#93AAEE';
          roundRectPath(ctx, openX, L.horizonY - 6, openRight - openX, dipH + 6, 12);
          ctx.fill();
        }
      }
    }

    drawLoomAndTapestry(ctx, L, state, nowSec) {
      const { loomX, loomInnerW, loomBottomY, railW, blockW, blockH, numCols } = L;
      const columns = state.columns;

      // Subtle shadow behind loom
      ctx.save();
      ctx.fillStyle = 'rgba(35, 45, 95, 0.18)';
      roundRectPath(ctx, loomX - railW - 2, -6, loomInnerW + railW * 2 + 4, loomBottomY + 13, 8);
      ctx.fill();
      ctx.restore();

      // Clip interior of loom so stitches cleanly emerge from the top of the viewport
      ctx.save();
      ctx.beginPath();
      ctx.rect(loomX, 0, loomInnerW, loomBottomY + 6);
      ctx.clip();

      // Backing fabric recess behind empty columns
      ctx.fillStyle = '#7E95DC';
      ctx.fillRect(loomX, 0, loomInnerW, loomBottomY);

      // Draw each vertical column stack independently from bottom up
      for (let c = 0; c < numCols; c++) {
        const col = columns[c];
        const colX = loomX + c * blockW;
        if (col.length === 0) continue;

        let cursorY = loomBottomY;
        for (let i = 0; i < col.length; i++) {
          const blk = col[i];
          const remainFrac = Math.max(0, 1 - blk.progress);
          const visH = blockH * remainFrac;
          if (visH <= 0.3) continue;

          const drawY = cursorY - visH;
          if (drawY > loomBottomY + 4) {
            cursorY = drawY;
            continue;
          }
          if (cursorY < -blockH) break; // above viewport

          const tile = this.getStitchTile(blk.color, blockW, blockH, numCols);
          // Clip source from TOP of tile so bottom unravels away smoothly!
          const srcH = Math.max(1, Math.round(tile.height * remainFrac));
          ctx.drawImage(
            tile,
            0,
            0,
            tile.width,
            srcH,
            colX,
            drawY,
            blockW + 0.4,
            visH + 0.4
          );

          // If this is the bottom-most block, draw cute cast-on knit loops along bottom edge
          if (i === 0) {
            const pal = PALETTE[blk.color] || PALETTE.red;
            const wales = numCols <= 3 ? 6 : numCols <= 7 ? 4 : 3;
            const waleW = blockW / wales;
            const stitchRows = numCols <= 3 ? 5 : 4;
            const rowFloat = blk.progress * stitchRows;
            const rowIdx = Math.floor(rowFloat);
            const rowT = rowFloat - rowIdx;
            const leftToRight = rowIdx % 2 === 0;

            for (let w = 0; w < wales; w++) {
              // Hide already-unzipped stitch loops on the active bottom row
              const walePos = (w + 0.5) / wales;
              if (blk.unravelingBy !== null) {
                if (leftToRight && walePos < rowT) continue;
                if (!leftToRight && walePos > 1 - rowT) continue;
              }
              const lx = colX + (w + 0.5) * waleW;
              ctx.fillStyle = pal.dark;
              ctx.beginPath();
              ctx.arc(lx, loomBottomY + 1.2, Math.max(1.5, waleW * 0.28), 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = pal.main;
              ctx.beginPath();
              ctx.arc(lx, loomBottomY + 0.6, Math.max(1.1, waleW * 0.21), 0, Math.PI * 2);
              ctx.fill();
            }
          }

          cursorY = drawY;
        }
      }
      ctx.restore();

      // Left & Right warm wooden loom rails
      const drawWoodRail = (rx) => {
        const g = ctx.createLinearGradient(rx, 0, rx + railW, 0);
        g.addColorStop(0, '#F5B567');
        g.addColorStop(0.45, '#E49440');
        g.addColorStop(1, '#BC6D22');
        ctx.fillStyle = g;
        roundRectPath(ctx, rx, -6, railW, loomBottomY + 12, railW * 0.45);
        ctx.fill();
        ctx.strokeStyle = '#9C5416';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Subtle highlight line along wood
        ctx.fillStyle = 'rgba(255,240,210,0.35)';
        ctx.fillRect(rx + 1.8, 0, 1.8, loomBottomY + 1);
      };
      drawWoodRail(loomX - railW);
      drawWoodRail(loomX + loomInnerW);
    }

    drawTutorialCard(ctx, L, tutorial, nowSec) {
      const { x, y, w, h } = L.tutRect;
      const bob = Math.sin(nowSec * 3.0) * 1.5;

      ctx.save();
      ctx.translate(0, bob);

      // Shadow
      ctx.fillStyle = 'rgba(30, 35, 80, 0.22)';
      roundRectPath(ctx, x, y + 4, w, h, 14);
      ctx.fill();

      // Cream body + warm brown border
      ctx.fillStyle = '#FFF5E4';
      roundRectPath(ctx, x, y, w, h, 14);
      ctx.fill();
      ctx.strokeStyle = '#533B2C';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Left mini preview illustration box
      const boxS = h - 16;
      const boxX = x + 10;
      const boxY = y + 8;
      ctx.fillStyle = '#E0E8FB';
      roundRectPath(ctx, boxX, boxY, boxS, boxS, 9);
      ctx.fill();
      ctx.strokeStyle = '#99A8CC';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (tutorial.icon === 'mystery') {
        // Two mini '?' tiles
        const tileS = (boxS - 10) / 2;
        for (let i = 0; i < 2; i++) {
          const tx = boxX + 4 + i * (tileS + 2);
          const ty = boxY + (boxS - tileS) / 2;
          ctx.fillStyle = '#FFFFFF';
          roundRectPath(ctx, tx, ty, tileS, tileS, 4);
          ctx.fill();
          ctx.fillStyle = '#737A91';
          ctx.beginPath();
          ctx.arc(tx + tileS / 2, ty + tileS / 2, tileS * 0.36, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#333747';
          ctx.font = `900 ${Math.round(tileS * 0.56)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('?', tx + tileS / 2, ty + tileS / 2 + 0.5);
        }
      } else {
        // Mini dispenser icon
        const cx = boxX + boxS / 2;
        const cy = boxY + boxS / 2;
        ctx.fillStyle = '#B5BCEB';
        roundRectPath(ctx, cx - 12, cy - 14, 24, 28, 8);
        ctx.fill();
        ctx.strokeStyle = '#6B72A3';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('3', cx, cy + 1);
      }

      // Right text labels (matching Video 1 styling!)
      const textCx = x + boxS + 18 + (w - boxS - 24) / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = '#3A2A20';
      ctx.font = '800 13px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(tutorial.title, textCx, y + h * 0.25);

      // Highlighted orange-brown text with crisp light stroke
      ctx.font = '900 14px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FFE08A';
      ctx.strokeText(tutorial.line1, textCx, y + h * 0.54);
      ctx.fillStyle = '#A83814';
      ctx.fillText(tutorial.line1, textCx, y + h * 0.54);

      ctx.strokeText(tutorial.line2, textCx, y + h * 0.80);
      ctx.fillText(tutorial.line2, textCx, y + h * 0.80);

      ctx.restore();
    }

    drawBoard(ctx, L, state, nowSec) {
      const { boardX, boardY, boardW, boardH, cellSize, gap } = L;
      const { boardRows, boardCols } = state.level;
      const grid = state.grid;

      // Board outer tray backing
      ctx.save();
      ctx.fillStyle = 'rgba(24, 20, 44, 0.36)';
      roundRectPath(ctx, boardX - 6, boardY - 2, boardW + 12, boardH + 12, 14);
      ctx.fill();

      ctx.fillStyle = '#BCC6DF';
      roundRectPath(ctx, boardX - 4, boardY - 4, boardW + 8, boardH + 9, 12);
      ctx.fill();
      ctx.restore();

      // Pass 1: Draw all individual square white ceramic base tiles (except corner cutout walls at top corners)
      for (let r = 0; r < boardRows; r++) {
        for (let c = 0; c < boardCols; c++) {
          const cell = grid[r][c];
          const tx = boardX + c * (cellSize + gap);
          const ty = boardY + r * (cellSize + gap);

          // Corner walls on row 0 col 0 / last col blend cleanly into dark indigo background like Video 2!
          if (cell.type === 'wall' && r === 0 && (c === 0 || c === boardCols - 1)) {
            ctx.fillStyle = '#38335B';
            roundRectPath(ctx, tx - 2, ty - 3, cellSize + 4, cellSize + 5, 7);
            ctx.fill();
            continue;
          }

          // Tile bottom shadow lip
          ctx.fillStyle = '#CFD8EC';
          roundRectPath(ctx, tx, ty + 2.5, cellSize, cellSize, Math.max(5, cellSize * 0.16));
          ctx.fill();

          // Tile top surface (brighter white if empty/walkable!)
          ctx.fillStyle = cell.type === 'empty' ? '#EDF2FC' : '#F7F9FF';
          roundRectPath(ctx, tx, ty, cellSize, cellSize - 1, Math.max(5, cellSize * 0.16));
          ctx.fill();

          // Subtle inner glow highlight when in 随心选 (Grab Any) mode
          if (state.grabMode && cell.type === 'spool') {
            const pulse = 0.55 + 0.45 * Math.sin(nowSec * 6);
            ctx.strokeStyle = `rgba(255, 205, 50, ${pulse})`;
            ctx.lineWidth = 2.4;
            roundRectPath(ctx, tx + 1, ty + 1, cellSize - 2, cellSize - 3, Math.max(4, cellSize * 0.15));
            ctx.stroke();
          }
        }
      }

      // Pass 2: Draw merged interior wall blocks (like 1x2 dark pillar in Level 5!)
      const drawnGroups = new Set();
      for (let r = 0; r < boardRows; r++) {
        for (let c = 0; c < boardCols; c++) {
          const cell = grid[r][c];
          if (cell.type !== 'wall') continue;
          if (r === 0 && (c === 0 || c === boardCols - 1)) continue;
          const gid = cell.group || `${r}_${c}`;
          if (drawnGroups.has(gid)) continue;
          drawnGroups.add(gid);

          // Find bounding box of this wall group
          let minR = r, maxR = r, minC = c, maxC = c;
          for (let rr = 0; rr < boardRows; rr++) {
            for (let cc = 0; cc < boardCols; cc++) {
              const other = grid[rr][cc];
              if (other.type === 'wall' && (other.group || `${rr}_${cc}`) === gid) {
                minR = Math.min(minR, rr);
                maxR = Math.max(maxR, rr);
                minC = Math.min(minC, cc);
                maxC = Math.max(maxC, cc);
              }
            }
          }
          const wx = boardX + minC * (cellSize + gap) + 1;
          const wy = boardY + minR * (cellSize + gap) - 3;
          const ww = (maxC - minC + 1) * cellSize + (maxC - minC) * gap - 2;
          const wh = (maxR - minR + 1) * cellSize + (maxR - minR) * gap + 2;

          // Cast shadow
          ctx.fillStyle = 'rgba(20, 22, 42, 0.35)';
          roundRectPath(ctx, wx + 2, wy + 5, ww, wh, 9);
          ctx.fill();

          // 3D base body
          ctx.fillStyle = '#26293F';
          roundRectPath(ctx, wx, wy + 3, ww, wh, 9);
          ctx.fill();

          // 3D raised top face
          const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh - 6);
          wg.addColorStop(0, '#474B6B');
          wg.addColorStop(1, '#343752');
          ctx.fillStyle = wg;
          roundRectPath(ctx, wx, wy, ww, wh - 6, 8);
          ctx.fill();

          ctx.strokeStyle = 'rgba(255,255,255,0.12)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }

      // Pass 3: Draw row by row (top-to-bottom painter's order so tall 3D spools overlap cleanly!)
      for (let r = 0; r < boardRows; r++) {
        for (let c = 0; c < boardCols; c++) {
          const cell = grid[r][c];
          const tx = boardX + c * (cellSize + gap);
          const ty = boardY + r * (cellSize + gap);
          const cx = tx + cellSize / 2;
          const cy = ty + cellSize / 2;

          if (cell.type === 'dispenser') {
            this.drawDispenser(ctx, tx, ty, cellSize, cell);
          } else if (cell.type === 'spool') {
            const isHinted = state.hintCell && state.hintCell.r === r && state.hintCell.c === c;
            if (cell.active) {
              this.drawStandingSpool(ctx, cx, cy, cellSize, cell, nowSec, isHinted);
            } else {
              this.drawFlatSpool(ctx, cx, cy, cellSize, cell, isHinted);
            }
          }
        }
      }
    }

    drawFlatSpool(ctx, cx, cy, cellSize, cell, isHinted) {
      const r = cellSize * 0.415;
      let ox = 0;
      if (cell.shakeAnim > 0) {
        ox = Math.sin(cell.shakeAnim * Math.PI * 6) * 4 * cell.shakeAnim;
      }
      ctx.save();
      ctx.translate(cx + ox, cy);

      if (cell.hidden) {
        // Grey mystery '?' flat disc
        ctx.fillStyle = 'rgba(30, 35, 65, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 2.5, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#535A70';
        ctx.beginPath();
        ctx.arc(0, 1.5, r, 0, Math.PI * 2);
        ctx.fill();

        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
        g.addColorStop(0, '#939BB5');
        g.addColorStop(1, '#68708A');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, -0.8, r * 0.96, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(38, 42, 64, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#252A3B';
        ctx.font = `900 ${Math.round(r * 1.22)}px "PingFang SC", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', 0, 0.5);
      } else {
        const pal = PALETTE[cell.color] || PALETTE.red;
        // Soft recessed shadow
        ctx.fillStyle = 'rgba(26, 30, 62, 0.26)';
        ctx.beginPath();
        ctx.arc(0, 2.6, r, 0, Math.PI * 2);
        ctx.fill();

        // Dark 3D rim
        ctx.fillStyle = pal.dark;
        ctx.beginPath();
        ctx.arc(0, 1.6, r, 0, Math.PI * 2);
        ctx.fill();

        // Top rounded dome
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
        g.addColorStop(0, pal.light);
        g.addColorStop(0.55, pal.main);
        g.addColorStop(1, pal.dark);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, -0.8, r * 0.95, 0, Math.PI * 2);
        ctx.fill();

        // Crisp subtle rim contour so white/light discs pop sharply on white ceramic tiles
        ctx.strokeStyle = pal.deep;
        ctx.globalAlpha = cell.color === 'white' ? 0.55 : 0.32;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Subtle crisp inner highlight arc
        ctx.strokeStyle = 'rgba(255,255,255,0.42)';
        ctx.lineWidth = Math.max(1.3, r * 0.13);
        ctx.beginPath();
        ctx.arc(0, -0.8, r * 0.68, -Math.PI * 0.85, -Math.PI * 0.25);
        ctx.stroke();
      }

      if (isHinted) {
        ctx.strokeStyle = '#FFD93D';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    drawStandingSpool(ctx, cx, cy, cellSize, cell, nowSec, isHinted) {
      const pal = PALETTE[cell.color] || PALETTE.red;
      const pop = cell.popAnim || 0;
      const bounceScale = pop > 0 ? 1 + Math.sin(pop * Math.PI) * 0.26 : 1;
      const idleBob = Math.sin(nowSec * 3.2 + cx * 0.05) * 1.2;

      ctx.save();
      ctx.translate(cx, cy + idleBob);
      ctx.scale(bounceScale, bounceScale);

      // Tall, chunky, unmistakable 3D standing yarn pillar rising proud above its tile!
      this.drawBobbin3D(ctx, 0, -cellSize * 0.04, cellSize * 0.43, cellSize * 0.98, pal, 0, 0);

      // Golden pulse ring + bouncing indicator if hinted
      if (isHinted) {
        const pulse = 0.6 + 0.4 * Math.sin(nowSec * 8);
        ctx.strokeStyle = `rgba(255, 224, 60, ${pulse})`;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.arc(0, -cellSize * 0.14, cellSize * 0.54 + pulse * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    // Core 3D Bobbin / Spool renderer used on board (fill=0) AND in dock (fill=0..1 winding yarn!)
    drawBobbin3D(ctx, x, y, rx, bodyH, pal, fillFrac = 0, spinPhase = 0) {
      const ry = rx * 0.54;
      const bottomY = y + bodyH * 0.24;
      const topY = bottomY - bodyH * 0.66;
      const coreRx = rx * 0.56;

      ctx.save();
      ctx.translate(x, 0);

      // 1. Cast shadow beneath bobbin
      ctx.fillStyle = 'rgba(18, 22, 48, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, bottomY + ry * 0.58, rx * 1.06, ry * 0.88, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Bottom flange thickness + rim (with crisp dark outline for mobile legibility)
      ctx.fillStyle = pal.deep;
      ctx.beginPath();
      ctx.ellipse(0, bottomY + 3.4, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 24, 46, 0.5)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.fillStyle = pal.flangeDark;
      ctx.beginPath();
      ctx.ellipse(0, bottomY + 1.2, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = pal.flange;
      ctx.beginPath();
      ctx.ellipse(0, bottomY - 0.6, rx * 0.96, ry * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3. Central spindle core (bold 3D plastic column!)
      const coreGrad = ctx.createLinearGradient(-coreRx, 0, coreRx, 0);
      coreGrad.addColorStop(0, pal.dark);
      coreGrad.addColorStop(0.36, pal.light);
      coreGrad.addColorStop(0.68, pal.main);
      coreGrad.addColorStop(1, pal.deep);
      ctx.fillStyle = coreGrad;
      ctx.fillRect(-coreRx, topY, coreRx * 2, bottomY - topY);

      // Crisp left/right column outlines so stem reads sharply on small phone screens
      ctx.strokeStyle = 'rgba(20, 24, 46, 0.45)';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(-coreRx, topY);
      ctx.lineTo(-coreRx, bottomY);
      ctx.moveTo(coreRx, topY);
      ctx.lineTo(coreRx, bottomY);
      ctx.stroke();

      // Subtle vertical ribs on empty spindle
      ctx.strokeStyle = 'rgba(0,0,0,0.14)';
      ctx.lineWidth = 1;
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(k * coreRx * 0.45, topY + 2);
        ctx.lineTo(k * coreRx * 0.45, bottomY - 1);
        ctx.stroke();
      }

      // 4. Wound Yarn Coils (grows bottom -> top as fillFrac goes 0 -> 1!)
      const clampedFill = Math.max(0, Math.min(1, fillFrac));
      if (clampedFill > 0.01) {
        const yarnRx = rx * (0.74 + clampedFill * 0.24);
        const maxCoilH = (bottomY - topY) * 1.08;
        const coilH = maxCoilH * clampedFill;
        const coilTopY = bottomY - coilH;

        // Cylindrical wound yarn body
        const yarnGrad = ctx.createLinearGradient(-yarnRx, 0, yarnRx, 0);
        yarnGrad.addColorStop(0, pal.dark);
        yarnGrad.addColorStop(0.32, pal.light);
        yarnGrad.addColorStop(0.62, pal.main);
        yarnGrad.addColorStop(1, pal.deep);
        ctx.fillStyle = yarnGrad;

        ctx.beginPath();
        ctx.ellipse(0, bottomY - 1, yarnRx, ry * 0.85, 0, 0, Math.PI);
        ctx.lineTo(-yarnRx, coilTopY);
        ctx.ellipse(0, coilTopY, yarnRx, ry * 0.8, 0, Math.PI, Math.PI * 2);
        ctx.lineTo(yarnRx, bottomY - 1);
        ctx.closePath();
        ctx.fill();

        // Horizontal wrapped yarn strand ridges!
        const strandSpacing = Math.max(3.2, bodyH * 0.11);
        const numStrands = Math.max(1, Math.floor(coilH / strandSpacing));
        for (let s = 0; s < numStrands; s++) {
          const sy = bottomY - 2 - (s + 0.5) * (coilH / numStrands);
          ctx.strokeStyle = s % 2 === 0 ? pal.deep : pal.light;
          ctx.globalAlpha = s % 2 === 0 ? 0.34 : 0.24;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(0, sy, yarnRx * 0.98, ry * 0.65, 0, 0.12, Math.PI - 0.12);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // Spinning sheen shimmer when actively winding
        if (spinPhase > 0) {
          const sx = Math.sin(spinPhase * 12) * yarnRx * 0.5;
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(sx - 2.5, coilTopY, 5, coilH);
        }

        // Top cap of wound yarn cylinder (at >=92% yarn covers over the flange like a thick yarn roll!)
        if (clampedFill > 0.88) {
          ctx.fillStyle = pal.main;
          ctx.beginPath();
          ctx.ellipse(0, coilTopY, yarnRx, ry * 0.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = pal.light;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(0, coilTopY, yarnRx * 0.72, ry * 0.56, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 5. Top plastic flange (sits cleanly on top of spindle)
      const flangeLift = clampedFill > 0.88 ? (clampedFill - 0.88) * 10 : 0;
      const topFlangeY = topY - flangeLift;

      if (clampedFill <= 0.96) {
        // Flange underside rim
        ctx.fillStyle = pal.deep;
        ctx.beginPath();
        ctx.ellipse(0, topFlangeY + 2.6, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 24, 46, 0.52)';
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // Flange main face
        const topGrad = ctx.createRadialGradient(-rx * 0.3, topFlangeY - ry * 0.3, rx * 0.08, 0, topFlangeY, rx);
        topGrad.addColorStop(0, pal.light);
        topGrad.addColorStop(0.65, pal.flange);
        topGrad.addColorStop(1, pal.flangeDark);
        ctx.fillStyle = topGrad;
        ctx.beginPath();
        ctx.ellipse(0, topFlangeY, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 24, 46, 0.36)';
        ctx.lineWidth = 1.05;
        ctx.stroke();

        // Inner center bobbin hole
        ctx.fillStyle = pal.deep;
        ctx.beginPath();
        ctx.ellipse(0, topFlangeY + 0.4, rx * 0.3, ry * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(20,24,40,0.45)';
        ctx.beginPath();
        ctx.ellipse(0, topFlangeY + 0.9, rx * 0.22, ry * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();

        // Crisp glossy rim highlight
        ctx.strokeStyle = 'rgba(255,255,255,0.48)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, topFlangeY - 0.3, rx * 0.86, ry * 0.84, 0, -Math.PI * 0.88, -Math.PI * 0.16);
        ctx.stroke();
      } else {
        // Full 100% fat yarn roll top center hole (matching Video 1 00:21.000!)
        ctx.fillStyle = pal.deep;
        ctx.beginPath();
        ctx.ellipse(0, topFlangeY + 1, rx * 0.32, ry * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    drawDispenser(ctx, tx, ty, cellSize, cell) {
      const eject = cell.ejectAnim || 0;
      const sx = 1 + Math.sin(eject * Math.PI) * 0.14;
      const sy = 1 - Math.sin(eject * Math.PI) * 0.1;

      const cx = tx + cellSize / 2;
      const cy = ty + cellSize / 2;
      const w = cellSize * 0.84;
      const h = cellSize * 0.88;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);

      // Cast shadow
      ctx.fillStyle = 'rgba(25, 28, 60, 0.28)';
      roundRectPath(ctx, -w / 2, -h / 2 + 4, w, h, w * 0.34);
      ctx.fill();

      // Cylindrical tube body (silver-lavender metallic shading matching Video 1 & 2!)
      const g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      g.addColorStop(0, '#949AC2');
      g.addColorStop(0.28, '#E6E9FA');
      g.addColorStop(0.65, '#C4C9EA');
      g.addColorStop(1, '#848AB5');
      ctx.fillStyle = g;
      roundRectPath(ctx, -w / 2, -h / 2 - 2, w, h, w * 0.36);
      ctx.fill();

      ctx.strokeStyle = '#6A709A';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Directional output mouth rim (shows which direction it fires!)
      ctx.fillStyle = '#53587E';
      if (cell.dir === 'UP') {
        ctx.beginPath();
        ctx.ellipse(0, -h / 2 + 2, w * 0.35, h * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
        // Tiny upward arrow chevron above number
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.moveTo(0, -h / 2 + 4);
        ctx.lineTo(-4, -h / 2 + 9);
        ctx.lineTo(4, -h / 2 + 9);
        ctx.closePath();
        ctx.fill();
      } else if (cell.dir === 'RIGHT') {
        ctx.beginPath();
        ctx.ellipse(w / 2 - 2, -1, w * 0.14, h * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.moveTo(w / 2 - 4, -1);
        ctx.lineTo(w / 2 - 9, -5);
        ctx.lineTo(w / 2 - 9, 3);
        ctx.closePath();
        ctx.fill();
      } else if (cell.dir === 'LEFT') {
        ctx.beginPath();
        ctx.ellipse(-w / 2 + 2, -1, w * 0.14, h * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 4, -1);
        ctx.lineTo(-w / 2 + 9, -5);
        ctx.lineTo(-w / 2 + 9, 3);
        ctx.closePath();
        ctx.fill();
      } else if (cell.dir === 'DOWN') {
        ctx.beginPath();
        ctx.ellipse(0, h / 2 - 3, w * 0.35, h * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Count number (bold white with dark lavender-navy outline, disappears at 0!)
      const remain = cell.queue.length;
      if (remain > 0) {
        const fontSize = Math.round(cellSize * 0.52);
        ctx.font = `900 ${fontSize}px "Arial Rounded MT Bold", "PingFang SC", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#5B6294';
        ctx.strokeText(String(remain), 0, 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(String(remain), 0, 2);
      } else {
        // Subtle glossy smooth closed cap when empty
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.ellipse(0, -4, w * 0.28, h * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    drawDock(ctx, L, state, nowSec) {
      const { slotRects, slotSize } = L;
      const emptyUnlockedIndices = [];
      for (let i = 0; i < state.slots.length; i++) {
        if (!state.slots[i].locked && !state.slots[i].spool) {
          emptyUnlockedIndices.push(i);
        }
      }
      const isDangerWarning = emptyUnlockedIndices.length === 1;
      const isFullDanger = emptyUnlockedIndices.length === 0;

      for (let i = 0; i < state.slots.length; i++) {
        const slot = state.slots[i];
        const rect = slotRects[i];
        const { x, y, w, h, cx, cy } = rect;

        if (slot.locked) {
          // Locked '解锁' video-ad style button (clickable to unlock extra slot!)
          ctx.save();
          ctx.fillStyle = '#CBD6F2';
          roundRectPath(ctx, x, y + 3, w, h, 10);
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          roundRectPath(ctx, x, y, w, h, 10);
          ctx.fill();
          ctx.strokeStyle = '#738DD6';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // Cute blue video camera icon
          const camW = w * 0.46;
          const camH = h * 0.30;
          const camX = cx - camW * 0.56;
          const camY = y + h * 0.17;
          ctx.fillStyle = '#3B6EE8';
          roundRectPath(ctx, camX, camY, camW, camH, 4);
          ctx.fill();
          // Camera lens triangle
          ctx.beginPath();
          ctx.moveTo(camX + camW - 1, camY + camH * 0.5);
          ctx.lineTo(camX + camW + 6, camY + 1.5);
          ctx.lineTo(camX + camW + 6, camY + camH - 1.5);
          ctx.closePath();
          ctx.fill();
          // White play triangle inside camera
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(camX + camW * 0.38, camY + camH * 0.24);
          ctx.lineTo(camX + camW * 0.72, camY + camH * 0.5);
          ctx.lineTo(camX + camW * 0.38, camY + camH * 0.76);
          ctx.closePath();
          ctx.fill();

          // '解锁' label
          ctx.fillStyle = '#3B6EE8';
          ctx.font = `800 ${Math.max(10, Math.round(w * 0.25))}px "PingFang SC", "Microsoft YaHei", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('解锁', cx, y + h * 0.75);
          ctx.restore();
          continue;
        }

        // Unlocked slot tile
        const showWarning = isDangerWarning && !slot.spool;
        const showFullFlash = isFullDanger && slot.spool && state.deadlockTimer > 0.05;

        ctx.save();
        // Bottom 3D rim
        ctx.fillStyle = showWarning ? '#E05353' : '#C8D3EE';
        roundRectPath(ctx, x, y + 3, w, h, 10);
        ctx.fill();

        // Main white slot face
        ctx.fillStyle = showFullFlash ? '#FFD7D7' : '#F8FAFF';
        roundRectPath(ctx, x, y, w, h, 10);
        ctx.fill();

        ctx.strokeStyle = showWarning
          ? `rgba(235, 56, 56, ${0.7 + 0.3 * Math.sin(nowSec * 10)})`
          : '#7B8EC4';
        ctx.lineWidth = showWarning ? 2.4 : 1.5;
        ctx.stroke();

        // Pulsing red warning triangle '⚠️' on last remaining empty slot!
        if (showWarning) {
          const s = 1 + 0.06 * Math.sin(nowSec * 9);
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(s, s);
          const triR = w * 0.34;
          ctx.fillStyle = '#E63636';
          ctx.beginPath();
          ctx.moveTo(0, -triR * 0.92);
          ctx.lineTo(triR, triR * 0.78);
          ctx.lineTo(-triR, triR * 0.78);
          ctx.closePath();
          ctx.fill();
          ctx.lineJoin = 'round';
          ctx.strokeStyle = '#E63636';
          ctx.lineWidth = 4;
          ctx.stroke();

          // White '!'
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(-1.8, -triR * 0.42, 3.6, triR * 0.62);
          ctx.beginPath();
          ctx.arc(0, triR * 0.44, 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Occupied spool sitting in this slot (not flying in or completing)
        const sp = slot.spool;
        if (sp && sp.state === 'idle') {
          const pal = PALETTE[sp.color] || PALETTE.red;
          const fillFrac = Math.max(0, Math.min(1, sp.displayFill / 3));
          const isPulling = sp.activeStreams > 0;
          const wobble = isPulling ? Math.sin(nowSec * 22) * 1.1 : 0;

          this.drawBobbin3D(
            ctx,
            cx + wobble,
            cy - 6,
            slotSize * 0.39,
            slotSize * 0.78,
            pal,
            fillFrac,
            isPulling ? nowSec : 0
          );

          // 3-Segment Progress Bar below slot (EXACT match to Video 1 & 2!)
          const barW = w * 0.94;
          const barH = 6.5;
          const barX = cx - barW / 2;
          const barY = y + h + 5;

          ctx.fillStyle = '#535A7E';
          roundRectPath(ctx, barX, barY, barW, barH, 3.2);
          ctx.fill();

          if (fillFrac > 0.005) {
            ctx.save();
            roundRectPath(ctx, barX, barY, barW, barH, 3.2);
            ctx.clip();
            ctx.fillStyle = pal.main;
            ctx.fillRect(barX, barY, barW * fillFrac, barH);
            ctx.fillStyle = pal.light;
            ctx.fillRect(barX, barY, barW * fillFrac, barH * 0.35);
            ctx.restore();
          }

          // Two crisp 1/3 and 2/3 divider ticks
          ctx.fillStyle = '#333852';
          ctx.fillRect(barX + barW / 3 - 0.6, barY, 1.2, barH);
          ctx.fillRect(barX + (barW * 2) / 3 - 0.6, barY, 1.2, barH);

          // Outer border of bar
          ctx.strokeStyle = '#383E5C';
          ctx.lineWidth = 1;
          roundRectPath(ctx, barX, barY, barW, barH, 3.2);
          ctx.stroke();

          // Live percentage text (`0%`, `33%`, `66%`, `100%`)
          const pct = Math.min(100, Math.floor(fillFrac * 100));
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 10px "Arial", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = 'rgba(42, 48, 86, 0.85)';
          ctx.strokeText(`${pct}%`, cx, barY + barH + 2.5);
          ctx.fillText(`${pct}%`, cx, barY + barH + 2.5);
        }

        ctx.restore();
      }
    }

    // Lively animated wavy braided yarn strands streaming from tapestry -> dock spools!
    drawYarnStrands(ctx, L, state, nowSec) {
      const { loomX, loomBottomY, blockW, numCols, slotRects, slotSize } = L;
      const stitchRows = numCols <= 3 ? 5 : 4;

      for (let c = 0; c < numCols; c++) {
        const col = state.columns[c];
        if (col.length === 0) continue;
        const blk = col[0];
        if (blk.unravelingBy === null) continue;

        const slotIdx = blk.unravelingBy;
        const slot = state.slots[slotIdx];
        if (!slot || !slot.spool) continue;

        const rect = slotRects[slotIdx];
        const pal = PALETTE[blk.color] || PALETTE.red;

        // Unzipping point oscillates smoothly across the bottom width of column c!
        const rowFloat = blk.progress * stitchRows;
        const rowIdx = Math.floor(rowFloat);
        const rowT = rowFloat - rowIdx;
        const leftToRight = rowIdx % 2 === 0;
        const fracX = leftToRight ? rowT : 1 - rowT;
        const startX = loomX + (c + 0.12 + fracX * 0.76) * blockW;
        const startY = loomBottomY + 1;

        // Target point on winding yarn bobbin in dock
        const fillFrac = Math.min(1, slot.spool.displayFill / 3);
        const endX = rect.cx + Math.sin(nowSec * 18 + c) * slotSize * 0.22;
        const endY = rect.cy - 4 - fillFrac * slotSize * 0.22;

        // Dynamic billowing Bezier control points with gentle whip wave
        const dx = endX - startX;
        const dy = endY - startY;
        const wave1 = Math.sin(nowSec * 15 + c * 1.9) * 14;
        const wave2 = Math.cos(nowSec * 13 + c * 2.7) * 12;

        const cp1x = startX + dx * 0.28 + wave1;
        const cp1y = startY + dy * 0.45 + 14;
        const cp2x = startX + dx * 0.72 + wave2;
        const cp2y = startY + dy * 0.82 + 10;

        ctx.save();
        ctx.lineCap = 'round';

        // Outer dark outline for braided wool look
        ctx.strokeStyle = pal.deep;
        ctx.lineWidth = 5.4;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, endX, endY);
        ctx.stroke();

        // Main vivid yarn color
        ctx.strokeStyle = pal.main;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, endX, endY);
        ctx.stroke();

        // Moving twisted ply dashed highlight along thread (creates rapid pulling illusion!)
        ctx.strokeStyle = pal.light;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 6]);
        ctx.lineDashOffset = -nowSec * 140;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, endX, endY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Small bright wool tug knot at unzip point
        ctx.fillStyle = pal.light;
        ctx.beginPath();
        ctx.arc(startX, startY, 2.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    drawFlyingSpools(ctx, L, state) {
      for (const slot of state.slots) {
        const sp = slot.spool;
        if (!sp || sp.state !== 'flying_in' || !sp.fly) continue;
        const t = Math.min(1, sp.fly.t / sp.fly.duration);
        // Smooth ease-out-cubic with parabolic hop!
        const ease = 1 - Math.pow(1 - t, 3);
        const arcH = -42 * Math.sin(t * Math.PI);
        const x = sp.fly.fromX + (sp.fly.toX - sp.fly.fromX) * ease;
        const y = sp.fly.fromY + (sp.fly.toY - sp.fly.fromY) * ease + arcH;
        const scale = 1 + 0.16 * Math.sin(t * Math.PI);
        const rot = Math.sin(t * Math.PI) * 0.25 * (sp.fly.toX >= sp.fly.fromX ? 1 : -1);

        const pal = PALETTE[sp.color] || PALETTE.red;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.scale(scale, scale);
        this.drawBobbin3D(ctx, 0, 0, L.slotSize * 0.39, L.slotSize * 0.74, pal, 0, 0);
        ctx.restore();
      }
    }

    drawCompletingSpools(ctx, L, state) {
      for (const item of state.completingSpools) {
        const t = Math.min(1, item.t / item.duration);
        const pal = PALETTE[item.color] || PALETTE.red;
        const liftY = -36 * Math.sin(t * Math.PI * 0.75);
        const scale = t < 0.35 ? 1 + (t / 0.35) * 0.28 : 1.28 * (1 - (t - 0.35) / 0.65);
        const alpha = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;

        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.translate(item.x, item.y + liftY);
        ctx.scale(Math.max(0.05, scale), Math.max(0.05, scale));
        this.drawBobbin3D(ctx, 0, 0, L.slotSize * 0.41, L.slotSize * 0.8, pal, 1.0, 0);
        ctx.restore();
      }
    }

    drawScissorsAnim(ctx, L, anim) {
      const t = Math.min(1, anim.t / anim.duration);
      const x = L.loomX - 30 + (L.loomInnerW + 60) * t;
      const y = L.loomBottomY - 8 + Math.sin(t * Math.PI * 3) * 4;
      const snipAngle = 0.28 + Math.abs(Math.sin(t * Math.PI * 5)) * 0.45;

      ctx.save();
      ctx.translate(x, y);

      // Glowing gold trail line behind scissors
      ctx.strokeStyle = 'rgba(255, 232, 110, 0.75)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-45, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();

      // Draw crisp cartoon blue-handled scissors!
      const drawBlade = (dir) => {
        ctx.save();
        ctx.rotate(dir * snipAngle);
        // Steel blade
        ctx.fillStyle = '#E6ECF5';
        ctx.strokeStyle = '#536078';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(26, dir * -3);
        ctx.lineTo(22, dir * 4);
        ctx.lineTo(-4, dir * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Blue handle ring
        ctx.strokeStyle = '#2B7BF5';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.ellipse(-15, dir * 8, 9, 6.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };
      drawBlade(-1);
      drawBlade(1);

      // Pivot screw
      ctx.fillStyle = '#FFD24C';
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    drawParticles(ctx, particles) {
      for (const p of particles) {
        const lifeFrac = Math.max(0, 1 - p.age / p.maxAge);
        ctx.save();
        ctx.globalAlpha = lifeFrac;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);

        if (p.shape === 'star') {
          ctx.fillStyle = p.color;
          const r = p.size * (0.5 + 0.5 * lifeFrac);
          ctx.beginPath();
          for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2;
            ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            ctx.lineTo(Math.cos(a + Math.PI / 4) * r * 0.35, Math.sin(a + Math.PI / 4) * r * 0.35);
          }
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === 'ring') {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2.5 * lifeFrac;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * (1.8 - lifeFrac), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * lifeFrac, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Glossy cyan-gold combo callout ('真棒', '太棒了', '绝佳', '超神') matching Video 2 00:45!
    drawComboBanner(ctx, L, banner) {
      const t = banner.age / banner.duration;
      const alpha = t < 0.15 ? t / 0.15 : t > 0.72 ? (1 - t) / 0.28 : 1;
      const scale = t < 0.18 ? 0.4 + (t / 0.18) * 0.72 : t < 0.32 ? 1.12 - ((t - 0.18) / 0.14) * 0.12 : 1.0;
      const cy = L.loomBottomY * 0.56;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(L.W / 2, cy);
      ctx.scale(scale, scale);

      // Horizontal cyan luminous streak
      const flare = ctx.createLinearGradient(-135, 0, 135, 0);
      flare.addColorStop(0, 'rgba(42, 186, 232, 0)');
      flare.addColorStop(0.25, 'rgba(42, 186, 232, 0.72)');
      flare.addColorStop(0.5, 'rgba(130, 238, 255, 0.92)');
      flare.addColorStop(0.75, 'rgba(42, 186, 232, 0.72)');
      flare.addColorStop(1, 'rgba(42, 186, 232, 0)');
      ctx.fillStyle = flare;
      ctx.fillRect(-135, -24, 270, 48);

      // Thick cyan-blue outer glow text + warm golden-white fill
      ctx.font = '900 42px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';

      ctx.lineWidth = 10;
      ctx.strokeStyle = '#1888C8';
      ctx.strokeText(banner.text, 0, 2);

      ctx.lineWidth = 5;
      ctx.strokeStyle = '#53D5FF';
      ctx.strokeText(banner.text, 0, 0);

      const tg = ctx.createLinearGradient(0, -22, 0, 22);
      tg.addColorStop(0, '#FFFFFF');
      tg.addColorStop(0.55, '#FFF6C8');
      tg.addColorStop(1, '#FFD154');
      ctx.fillStyle = tg;
      ctx.fillText(banner.text, 0, 0);

      ctx.restore();
    }

    drawBoosterBar(ctx, L, state, nowSec) {
      const items = [
        {
          id: 'scissors',
          label: '一剪没',
          count: state.boosters.scissors,
          active: false,
          gold: true,
        },
        {
          id: 'grab',
          label: state.grabMode ? '取消选' : '随心选',
          count: state.boosters.grab,
          active: state.grabMode,
          gold: false,
        },
        {
          id: 'hint',
          label: '智能提示',
          count: state.boosters.hint,
          active: !!state.hintCell,
          gold: false,
        },
      ];

      items.forEach((item, idx) => {
        const r = L.boosterRects[idx];
        const disabled = item.count <= 0 && !item.active;

        ctx.save();
        // Drop shadow
        ctx.fillStyle = 'rgba(15, 12, 32, 0.42)';
        roundRectPath(ctx, r.x, r.y + 5, r.w, r.h, 13);
        ctx.fill();

        // Outer beveled base
        ctx.fillStyle = item.gold
          ? '#CC8410'
          : item.active
            ? '#2E9655'
            : '#5B6285';
        roundRectPath(ctx, r.x, r.y + 3, r.w, r.h, 13);
        ctx.fill();

        // Main glossy button body
        const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
        if (item.gold) {
          g.addColorStop(0, '#FFF4B2');
          g.addColorStop(0.45, '#FFE061');
          g.addColorStop(1, '#F2AE24');
        } else if (item.active) {
          g.addColorStop(0, '#8CF5B1');
          g.addColorStop(1, '#36BD6A');
        } else {
          g.addColorStop(0, '#C7CEEB');
          g.addColorStop(1, '#929BBF');
        }
        ctx.fillStyle = g;
        ctx.globalAlpha = disabled ? 0.55 : 1;
        roundRectPath(ctx, r.x, r.y, r.w, r.h - 2, 12);
        ctx.fill();

        ctx.strokeStyle = item.gold ? '#FFFBE0' : 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Draw crisp vector icon in upper center
        const icx = r.x + r.w / 2;
        const icy = r.y + r.h * 0.37;
        if (item.id === 'scissors') {
          this.drawScissorsIcon(ctx, icx, icy);
        } else if (item.id === 'grab') {
          this.drawHandIcon(ctx, icx, icy);
        } else {
          this.drawBulbIcon(ctx, icx, icy, item.active ? nowSec : 0);
        }

        // Bold white-outlined label at bottom
        ctx.font = '900 13px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = item.gold ? '#6E3C00' : '#2D324D';
        ctx.strokeText(item.label, icx, r.y + r.h - 13);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(item.label, icx, r.y + r.h - 13);

        // Charge count badge top-right
        ctx.globalAlpha = 1;
        const bx = r.x + r.w - 6;
        const by = r.y + 4;
        ctx.fillStyle = item.count > 0 ? '#FF4B5C' : '#6D7491';
        ctx.beginPath();
        ctx.arc(bx, by, 10.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 11px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.count > 0 ? String(item.count) : '+', bx, by + 0.5);

        ctx.restore();
      });
    }

    drawScissorsIcon(ctx, cx, cy) {
      ctx.save();
      ctx.translate(cx, cy);
      // Blades
      ctx.strokeStyle = '#47546B';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-11, -7);
      ctx.lineTo(13, 6);
      ctx.moveTo(-11, 7);
      ctx.lineTo(13, -6);
      ctx.stroke();
      ctx.strokeStyle = '#EEF3FA';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-3, -2);
      ctx.lineTo(13, 6);
      ctx.moveTo(-3, 2);
      ctx.lineTo(13, -6);
      ctx.stroke();
      // Blue handles
      ctx.strokeStyle = '#2B7BF5';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(-12, -7.5, 5.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-12, 7.5, 5.2, 0, Math.PI * 2);
      ctx.stroke();
      // Screw
      ctx.fillStyle = '#FFD34E';
      ctx.beginPath();
      ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawHandIcon(ctx, cx, cy) {
      ctx.save();
      ctx.translate(cx, cy + 2);
      ctx.fillStyle = '#FFF0D6';
      ctx.strokeStyle = '#4C4363';
      ctx.lineWidth = 1.8;
      // Palm + pointing finger
      roundRectPath(ctx, -9, -4, 18, 13, 5);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, -4, -14, 6, 13, 3);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 2, -10, 5, 9, 2.5);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 7, -8, 4.5, 8, 2.2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    drawBulbIcon(ctx, cx, cy, glowPhase) {
      ctx.save();
      ctx.translate(cx, cy - 1);
      if (glowPhase > 0) {
        ctx.fillStyle = 'rgba(255, 232, 100, 0.45)';
        ctx.beginPath();
        ctx.arc(0, -2, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#FFE366';
      ctx.strokeStyle = '#534A2A';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, -3, 9.5, Math.PI * 0.22, Math.PI * 0.78, true);
      ctx.lineTo(-4.5, 7);
      ctx.lineTo(4.5, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Bulb screw base
      ctx.fillStyle = '#8F97B3';
      roundRectPath(ctx, -4.5, 7, 9, 5, 2);
      ctx.fill();
      ctx.stroke();
      // Specular gleam
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-3.5, -5.5, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  global.YarnRenderer = YarnRenderer;
})(typeof window !== 'undefined' ? window : globalThis);
