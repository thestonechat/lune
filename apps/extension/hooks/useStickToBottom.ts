import { useCallback, useEffect, useRef, useState } from 'react';

const NEAR_BOTTOM_PX = 48;

/**
 * Keeps a scroll container pinned to the bottom while its content grows (streaming), until the user scrolls up.
 * `following` turns false then, so the UI can offer "Jump to latest"; reaching the bottom again resumes following.
 */
export function useStickToBottom<S extends HTMLElement, C extends HTMLElement>() {
  const scrollRef = useRef<S>(null);
  const contentRef = useRef<C>(null);
  const followingRef = useRef(true);
  const [following, setFollowing] = useState(true);

  useEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    let lastTop = scroller.scrollTop;
    let lastHeight = scroller.scrollHeight;
    const onScroll = () => {
      const top = scroller.scrollTop;
      const height = scroller.scrollHeight;
      // Growth and our own scrolling only move down; moving up without the content shrinking is the user reading back.
      if (top < lastTop && height >= lastHeight) followingRef.current = false;
      else if (height - top - scroller.clientHeight < NEAR_BOTTOM_PX) followingRef.current = true;
      lastTop = top;
      lastHeight = height;
      setFollowing(followingRef.current);
    };
    const observer = new ResizeObserver(() => {
      if (followingRef.current) scroller.scrollTop = scroller.scrollHeight;
    });
    scroller.addEventListener('scroll', onScroll, { passive: true });
    observer.observe(content);
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      observer.disconnect();
    };
  }, []);

  const scrollToBottom = useCallback(() => {
    followingRef.current = true;
    setFollowing(true);
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, []);

  return { scrollRef, contentRef, following, scrollToBottom };
}
