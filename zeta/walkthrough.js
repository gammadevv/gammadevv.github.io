import { createWorld } from './scene.js?v=launch';

const film = document.querySelector('.film');
const screen = film.querySelector('.screen');
const canvas = document.querySelector('#world');
const chapters = [...film.querySelectorAll('.scene')];
const anchors = [...film.querySelectorAll('[data-stop]')];
const links = [...film.querySelectorAll('.chapter-rail a')];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const mouse = matchMedia('(pointer: fine)');
const clamp = n => Math.max(0, Math.min(1, n));
const ease = n => { const u = clamp(n); return u * u * (3 - 2 * u); };
let world;
let frame = 0;
let previousFrame = 0;
let index = -1;
let visible = true;
let position;
let cinematic = false;
const cursor = { x: 0, y: 0, targetX: 0, targetY: 0 };

const headings = chapters.map(chapter => {
    const title = chapter.querySelector('h2');
    if (!title) return [];
    const words = [];
    const accessibleName = title.innerHTML.replace(/<br\s*\/?>(\s*)/gi, ' ').replace(/\s+/g, ' ').trim();
    title.setAttribute('aria-label', accessibleName);
    for (const child of [...title.childNodes]) {
        if (child.nodeType !== Node.TEXT_NODE) continue;
        const content = document.createDocumentFragment();
        for (const chunk of child.textContent.split(/(\s+)/)) {
            if (!chunk.trim()) {
                content.append(chunk);
            } else {
                const word = document.createElement('span');
                word.className = 'title-word';
                word.textContent = chunk;
                words.push(word);
                content.append(word);
            }
        }
        child.replaceWith(content);
    }
    return words;
});

function toggleMotion() {
    if (!motion.matches) world ??= createWorld(canvas);
    cinematic = !motion.matches && Boolean(world);
    film.classList.toggle('is-cinematic', cinematic);
    for (const [i, anchor] of anchors.entries()) {
        const chapter = chapters[i + 1];
        const id = anchor.dataset.stop;
        (cinematic ? chapter : anchor).removeAttribute('id');
        (cinematic ? anchor : chapter).id = id;
    }
    if (cinematic) {
        world.resize();
        position = undefined;
        index = -1;
        const linkedChapter = anchors.find(anchor => location.hash === `#${anchor.id}`);
        if (linkedChapter) linkedChapter.scrollIntoView({ block: 'start', behavior: 'instant' });
        drawSoon();
    } else {
        for (const chapter of chapters) chapter.inert = false;
    }
}

function drawSoon() {
    if (!frame) frame = requestAnimationFrame(draw);
}

function draw(now) {
    frame = 0;
    if (!cinematic || !visible || document.hidden) return;
    if (now - previousFrame < 27) {
        drawSoon();
        return;
    }
    const elapsed = Math.min(75, now - previousFrame);
    previousFrame = now;
    const range = film.clientHeight - screen.clientHeight;
    const goal = clamp(-film.getBoundingClientRect().top / Math.max(1, range));
    position ??= goal;
    position += (goal - position) * (1 - Math.exp(-elapsed / 175));
    if (Math.abs(goal - position) < .0002) position = goal;
    const hoverEase = 1 - Math.exp(-elapsed / 230);
    cursor.x += (cursor.targetX - cursor.x) * hoverEase;
    cursor.y += (cursor.targetY - cursor.y) * hoverEase;
    const progress = position;
    const next = Math.min(chapters.length - 1, Math.floor((progress + .026) * chapters.length));
    if (next !== index) {
        index = next;
        for (const [i, chapter] of chapters.entries()) {
            chapter.inert = i !== index;
            chapter.toggleAttribute('data-current', i === index);
        }
        for (const [i, link] of links.entries()) {
            if (i === index) link.setAttribute('aria-current', 'step');
            else link.removeAttribute('aria-current');
        }
    }
    screen.style.setProperty('--progress', progress);
    for (const [i, chapter] of chapters.entries()) {
        const u = progress * chapters.length - i;
        const enter = i === 0 ? 1 : ease((u + .16) / .16);
        const exit = i === chapters.length - 1 ? 0 : ease((u - .78) / .19);
        chapter.style.setProperty('--visibility', enter * (1 - exit));
        chapter.style.setProperty('--rise', `${(1 - enter) * 38 - exit * 65}px`);
        chapter.style.setProperty('--defocus', `${(1 - enter + exit) * 4}px`);
        for (const [j, word] of headings[i].entries()) {
            const appear = ease((u + .17 - j * .017) / .13);
            word.style.setProperty('--word-rise', `${(1 - appear) * 21}px`);
            word.style.setProperty('--word-alpha', appear);
        }
    }
    world.draw(progress, now / 1000, cursor);
    if (world || position !== goal) drawSoon();
}

addEventListener('scroll', drawSoon, { passive: true });
addEventListener('pointermove', event => {
    if (!cinematic || !mouse.matches || event.pointerType !== 'mouse') return;
    cursor.targetX = event.clientX / innerWidth * 2 - 1;
    cursor.targetY = event.clientY / innerHeight * 2 - 1;
}, { passive: true });
document.documentElement.addEventListener('pointerleave', () => {
    cursor.targetX = cursor.targetY = 0;
});
addEventListener('resize', () => { world?.resize(); drawSoon(); });
document.addEventListener('visibilitychange', drawSoon);
new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) drawSoon();
}).observe(film);
motion.addEventListener('change', toggleMotion);
toggleMotion();
