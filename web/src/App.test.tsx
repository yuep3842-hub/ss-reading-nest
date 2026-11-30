import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NovelLocalCache, SessionBundle, SourceManifest } from "@ss/shared";
import { App } from "./App.js";
import { createNovelSourceManifest } from "./features/source-identity/source-manifest.js";
import { IndexedDbReadingCache } from "./storage/indexeddb-cache.js";

describe("App", () => {
  beforeEach(async () => {
    await deleteTestDatabase("ss-reading-nest");
    localStorage.clear();
    sessionStorage.clear();
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: { recentSessions: [] },
        callTool: vi.fn()
      }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the novel-only reading entry and bookshelf section", () => {
    render(<App />);
    expect(screen.getAllByText("MollyÂíåRowanÁöÑÂ∞è‰π¶Êàø").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "‰π¶Êû∂" })).toBeInTheDocument();
  });

  it("recovers the novel shelf when the opening result arrives late", async () => {
    const bundle = bookshelfBundle("late-output-book", "ÂêéÊù•ÊâæÂõûÁöÑÂ∞èËØ¥", 2, "light_chat", manifest("late-output", "a"));
    const callTool = vi.fn(async (name: string) => {
      if (name === "get_novel_bookshelf") {
        return { structuredContent: { bookshelfSessions: [bundle], recentSessions: [bundle] } };
      }
      return { structuredContent: {} };
    });
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: { recentSessions: [] },
        callTool
      }
    });

    render(<App />);

    expect(await screen.findByText("ÂêéÊù•ÊâæÂõûÁöÑÂ∞èËØ¥")).toBeInTheDocument();
    expect(callTool).toHaveBeenCalledWith("get_novel_bookshelf", {});
  });

  it("recovers the bookshelf directly when the client bridge omits tool data", async () => {
    const bundle = bookshelfBundle(
      "direct-recovery-book",
      "ÂÆ¢Êà∑Á´ØÁã¨Á´ãÊâæÂõûÁöÑÂ∞èËØ¥",
      23,
      "light_chat",
      manifest("direct-recovery", "b")
    );
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          bookshelfSessions: [bundle],
          recentSessions: [bundle],
          readingRecords: []
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: {
          sourceEndpointBase: "https://worker.example.test/source/private-token"
        },
        callTool: vi.fn().mockRejectedValue(new Error("client bridge unavailable"))
      }
    });

    render(<App />);

    expect(await screen.findByText("ÂÆ¢Êà∑Á´ØÁã¨Á´ãÊâæÂõûÁöÑÂ∞èËØ¥")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "https://worker.example.test/source/private-token/bootstrap",
      expect.objectContaining({ method: "GET", cache: "no-store" })
    );
  });

  it("falls back to the launcher when a mobile host blocks the private bookshelf tool", async () => {
    const bundle = bookshelfBundle(
      "mobile-fallback-book",
      "ÊâãÊú∫Á´ØÊâæÂõûÁöÑÂ∞èËØ¥",
      23,
      "light_chat",
      manifest("mobile-fallback", "m")
    );
    const callTool = vi.fn(async (name: string) => {
      if (name === "get_novel_bookshelf") {
        throw new Error("private app tool unavailable");
      }
      if (name === "open_reading_nest") {
        return {
          structuredContent: {
            count: 1,
            bookshelf: [
              {
                id: bundle.session.id,
                title: bundle.session.title,
                type: "novel",
                status: "active",
                currentPosition: "Á¨¨ 23 È°µ",
                currentPositionIndex: 23
              }
            ]
          },
          _meta: {
            privateBookshelf: {
              bookshelfSessions: [bundle],
              recentSessions: [bundle]
            }
          }
        };
      }
      return { structuredContent: {} };
    });
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: {},
        callTool
      }
    });

    render(<App />);

    expect(await screen.findByText("ÊâãÊú∫Á´ØÊâæÂõûÁöÑÂ∞èËØ¥")).toBeInTheDocument();
    expect(screen.getByText("1 Êú¨Â∞èËØ¥")).toBeInTheDocument();
    expect(callTool).toHaveBeenCalledWith("open_reading_nest", {});
  });

  it("keeps a safe bookshelf visible when the client omits private tool metadata", async () => {
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: {
          count: 1,
          bookshelf: [
            {
              id: "summary-only-book",
              title: "Âè™Êî∂Âà∞ÊëòË¶Å‰πüËÉΩÊâæÂõûÁöÑÂ∞èËØ¥",
              type: "novel",
              status: "active",
              currentPosition: "Á¨¨ 23 È°µ",
              currentPositionIndex: 23,
              updatedAt: "2026-07-23T15:40:36.147Z"
            }
          ]
        },
        callTool: vi.fn().mockRejectedValue(new Error("client bridge unavailable"))
      }
    });

    render(<App />);

    expect(await screen.findByText("Âè™Êî∂Âà∞ÊëòË¶Å‰πüËÉΩÊâæÂõûÁöÑÂ∞èËØ¥")).toBeInTheDocument();
    expect(screen.getByText("1 Êú¨Â∞èËØ¥")).toBeInTheDocument();
  });

  it("keeps the complete bookshelf and reading records when delayed host globals are partial", async () => {
    const bundle = bookshelfBundle(
      "stable-partial-book",
      "‰∏ç‰ºöË¢´ÊôöÂà∞ÁªìÊûúÂÜ≤ÊéâÁöÑÂ∞èËØ¥",
      23,
      "light_chat",
      manifest("stable-partial-source", "s")
    );
    const readingRecord = {
      id: "stable-record",
      sessionId: bundle.session.id,
      bookTitle: bundle.session.title,
      startedAt: "2026-07-29T21:06:00.000+08:00",
      endedAt: "2026-07-29T21:49:00.000+08:00",
      durationSeconds: 43 * 60,
      startPosition: { kind: "paragraph" as const, index: 17, total: 83, label: "Á¨¨ 17 È°µ" },
      endPosition: { kind: "paragraph" as const, index: 23, total: 83, label: "Á¨¨ 23 È°µ" },
      pagesRead: 7,
      operationId: "stable-record-op",
      createdAt: "2026-07-29T21:49:01.000+08:00"
    };
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: {
          bookshelfSessions: [bundle],
          recentSessions: [bundle],
          readingRecords: [readingRecord]
        },
        callTool: vi.fn().mockRejectedValue(new Error("host refresh unavailable"))
      }
    });

    render(<App />);

    expect(await screen.findByText(bundle.session.title)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "ÈòÖËØªËÆ∞ÂΩï" })[0]!);
    expect(screen.getByRole("heading", { name: bundle.session.title })).toBeInTheDocument();
    expect(screen.getAllByText(/43 ÂàÜÈíü/).length).toBeGreaterThan(0);

    if (window.openai) {
      window.openai.toolOutput = {
        count: 0,
        bookshelfSessions: [],
        recentSessions: [],
        readingRecords: []
      };
    }
    window.dispatchEvent(new Event("openai:set_globals"));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: bundle.session.title })).toBeInTheDocument();
      expect(screen.getAllByText(/43 ÂàÜÈíü/).length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getAllByRole("button", { name: "ÊàëÁöÑ‰π¶Êàø" })[0]!);
    expect(screen.getByText(bundle.session.title)).toBeInTheDocument();
    expect(screen.getByText("1 Êú¨Â∞èËØ¥")).toBeInTheDocument();
  });

  it("keeps mobile book details and reading inline until fullscreen is explicitly requested", async () => {
    const deviceCache = new IndexedDbReadingCache();
    const sourceManifest = manifest("mobile-cover-source", "m");
    const bundle = bookshelfBundle(
      "mobile-cover-session",
      "ÊâãÊú∫Â∞ÅÈù¢Á®≥ÂÆöÊÄßÊµãËØï",
      2,
      "light_chat",
      sourceManifest
    );
    await deviceCache.put(
      novelCache(bundle.session.id, bundle.session.title, sourceManifest, [
        "Á¨¨‰∏ÄÈ°µ„ÄÇ",
        "Á¨¨‰∫åÈ°µ„ÄÇ",
        "Á¨¨‰∏âÈ°µ„ÄÇ"
      ])
    );
    const requestDisplayMode = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("innerWidth", 390);
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: { bookshelfSessions: [bundle] },
        hostContext: {
          displayMode: "inline",
          availableDisplayModes: ["inline", "fullscreen"]
        },
        callTool: vi.fn(async () => ({
          structuredContent: { bookshelfSessions: [bundle] }
        })),
        requestDisplayMode
      }
    });

    render(<App />);

    await openBookProfile(bundle.session.title);
    expect(await screen.findByText("ÂèØ‰ª•ÁªßÁª≠ÈòÖËØª")).toBeInTheDocument();
    expect(requestDisplayMode).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: `ÁªßÁª≠ÈòÖËØª„Ää${bundle.session.title}„Äã` }));
    expect(await screen.findByText("Á¨¨‰∫åÈ°µ„ÄÇ")).toBeInTheDocument();
    expect(requestDisplayMode).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "ÂÖ®Â±èÈòÖËØª" }));
    await waitFor(() => {
      expect(requestDisplayMode).toHaveBeenCalledWith({ mode: "fullscreen" });
    });
    await deviceCache.remove(bundle.session.id);
  });

  it("continues from local text when the client host refresh never replies", async () => {
    const deviceCache = new IndexedDbReadingCache();
    const sourceManifest = manifest("stalled-host-source", "h");
    const bundle = bookshelfBundle(
      "stalled-host-session",
      "ÂÆ¢Êà∑Á´ØÂ§±ËÅî‰ªçÂèØÁª≠ËØª",
      2,
      "light_chat",
      sourceManifest
    );
    await deviceCache.put(
      novelCache(bundle.session.id, bundle.session.title, sourceManifest, [
        "Á¨¨‰∏ÄÈ°µ„ÄÇ",
        "Á¨¨‰∫åÈ°µ„ÄÇ",
        "Á¨¨‰∏âÈ°µ„ÄÇ"
      ])
    );
    const callTool = vi.fn(async () => ({
      structuredContent: { bookshelfSessions: [bundle] }
    }));
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: { bookshelfSessions: [bundle] },
        callTool
      }
    });

    render(<App />);
    await openBookProfile(bundle.session.title);
    expect(await screen.findByText("ÂèØ‰ª•ÁªßÁª≠ÈòÖËØª")).toBeInTheDocument();

    callTool.mockImplementation(() => new Promise(() => undefined));
    vi.useFakeTimers();
    fireEvent.click(
      screen.getByRole("button", { name: `ÁªßÁª≠ÈòÖËØª„Ää${bundle.session.title}„Äã` })
    );
    await vi.advanceTimersByTimeAsync(2_600);
    vi.useRealTimers();

    expect(await screen.findByText("Á¨¨‰∫åÈ°µ„ÄÇ")).toBeInTheDocument();
    await deviceCache.remove(bundle.session.id);
  });

  it("continues reading inline on desktop instead of opening picture in picture automatically", async () => {
    const deviceCache = new IndexedDbReadingCache();
    const sourceManifest = manifest("desktop-inline-source", "d");
    const bundle = bookshelfBundle(
      "desktop-inline-session",
      "ÁîµËÑëÁ´ØÂÜÖÂµåÁª≠ËØªÊµãËØï",
      2,
      "light_chat",
      sourceManifest
    );
    await deviceCache.put(
      novelCache(bundle.session.id, bundle.session.title, sourceManifest, [
        "Á¨¨‰∏ÄÈ°µ„ÄÇ",
        "Á¨¨‰∫åÈ°µ„ÄÇ",
        "Á¨¨‰∏âÈ°µ„ÄÇ"
      ])
    );
    const requestDisplayMode = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("innerWidth", 1200);
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: { bookshelfSessions: [bundle] },
        hostContext: {
          displayMode: "inline",
          availableDisplayModes: ["inline", "pip", "fullscreen"]
        },
        callTool: vi.fn(async () => ({
          structuredContent: { bookshelfSessions: [bundle] }
        })),
        requestDisplayMode,
        setWidgetState: vi.fn()
      }
    });

    render(<App />);

    await continueBook(bundle.session.title);
    expect(await screen.findByText("Á¨¨‰∫åÈ°µ„ÄÇ")).toBeInTheDocument();
    expect(requestDisplayMode).not.toHaveBeenCalledWith({ mode: "pip" });
    fireEvent.click(screen.getByRole("button", { name: "ÊÇ¨ÊµÆÈòÖËØª" }));
    await waitFor(() => {
      expect(requestDisplayMode).toHaveBeenCalledWith({ mode: "pip" });
    });
    await deviceCache.remove(bundle.session.id);
  });

  it("shows the library instead of a blank shell when saved reader state has no session", () => {
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: { recentSessions: [] },
        widgetState: { screen: "novel" },
        callTool: vi.fn(async () => ({ structuredContent: { bookshelfSessions: [] } }))
      }
    });

    render(<App />);

    expect(screen.getByRole("heading", { name: "‰π¶Êû∂" })).toBeInTheDocument();
    expect(screen.getByText("Ê≠£Âú®ÊâæÂõû‰Ω†ÁöÑÂ∞èËØ¥‰π¶Êû∂‚Ä¶")).toBeInTheDocument();
  });

  it("keeps the library visible while restoring a saved reader after the shelf arrives late", async () => {
    const deviceCache = new IndexedDbReadingCache();
    const sourceManifest = manifest("late-reader-source", "r");
    const bundle = bookshelfBundle("late-reader-session", "ÊôöÂà∞Áª≠ËØª", 2, "light_chat", sourceManifest);
    await deviceCache.put(
      novelCache("late-reader-session", "ÊôöÂà∞Áª≠ËØª", sourceManifest, [
        "Á¨¨‰∏ÄÈ°µ„ÄÇ",
        "Á¨¨‰∫åÈ°µ„ÄÇ",
        "Á¨¨‰∏âÈ°µ„ÄÇ"
      ])
    );
    const callTool = vi.fn(async (name: string) => {
      if (name === "get_novel_bookshelf") {
        return { structuredContent: { bookshelfSessions: [bundle], recentSessions: [bundle] } };
      }
      return { structuredContent: {} };
    });
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: { recentSessions: [] },
        widgetState: { screen: "novel", sessionId: "late-reader-session", positionIndex: 2 },
        callTool,
        setWidgetState: vi.fn()
      }
    });

    render(<App />);

    expect(screen.getByRole("heading", { name: "‰π¶Êû∂" })).toBeInTheDocument();
    expect(await screen.findByText("Á¨¨‰∫åÈ°µ„ÄÇ")).toBeInTheDocument();
    await deviceCache.remove("late-reader-session");
  });

  it("opens the novel setup without exposing model API settings", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ }));
    expect(screen.getByLabelText("‰ΩúÂìÅÂêç")).toBeInTheDocument();
    expect(screen.queryByText(/API key/i)).not.toBeInTheDocument();
  });

  it.each([
    ["txt", "Êµ∑ËæπÊù•‰ø°.txt", "Á¨¨‰∏ÄÊÆµ„ÄÇ\n\nÁ¨¨‰∫åÊÆµ„ÄÇ"],
    ["Markdown", "Èõ®Â§ú‰π¶Â∫ó.md", "# Á¨¨‰∏ÄÁ´†\n\nÊïÖ‰∫ãÂºÄÂßã‰∫Ü„ÄÇ"]
  ])("imports a %s novel file into the existing title and body fields", async (_kind, name, content) => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ }));

    fireEvent.change(screen.getByLabelText("‰∏ä‰º† TXT / Markdown"), {
      target: { files: [new File([content], name, { type: "text/plain" })] }
    });

    await waitFor(() => {
      expect(screen.getByLabelText("‰ΩúÂìÅÂêç")).toHaveValue(name.replace(/\.[^.]+$/, ""));
      expect(screen.getByLabelText("Â∞èËØ¥Ê≠£Êñá")).toHaveValue(content);
    });
  });

  it("keeps a title the user entered before importing a novel file", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ }));
    fireEvent.change(screen.getByLabelText("‰ΩúÂìÅÂêç"), { target: { value: "ÊàëÁöÑÊ†áÈ¢ò" } });

    fireEvent.change(screen.getByLabelText("‰∏ä‰º† TXT / Markdown"), {
      target: { files: [new File(["Ê≠£ÊñáÂÜÖÂÆπ„ÄÇ"], "Êñá‰ª∂Ê†áÈ¢ò.markdown", { type: "text/markdown" })] }
    });

    await waitFor(() => {
      expect(screen.getByLabelText("‰ΩúÂìÅÂêç")).toHaveValue("ÊàëÁöÑÊ†áÈ¢ò");
      expect(screen.getByLabelText("Â∞èËØ¥Ê≠£Êñá")).toHaveValue("Ê≠£ÊñáÂÜÖÂÆπ„ÄÇ");
    });
  });

  it("rejects unsupported novel file formats", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ }));

    fireEvent.change(screen.getByLabelText("‰∏ä‰º† TXT / Markdown"), {
      target: { files: [new File(["ÂÜÖÂÆπ"], "Â∞èËØ¥.pdf", { type: "application/pdf" })] }
    });

    expect(await screen.findByText("ÁõÆÂâçÊîØÊåÅ EPUB„ÄÅTXT Âíå Markdown ÊñáÊ°£„ÄÇ")).toBeInTheDocument();
    expect(screen.getByLabelText("Â∞èËØ¥Ê≠£Êñá")).toHaveValue("");
  });

  it("accepts novel files between 2 and 5 MiB", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ }));
    const content = "x".repeat(2 * 1024 * 1024 + 1);

    fireEvent.change(screen.getByLabelText("‰∏ä‰º† TXT / Markdown"), {
      target: { files: [new File([content], "ÈïøÁØá.txt", { type: "text/plain" })] }
    });

    expect(await screen.findByText("ÊñáÊ°£Â∑≤ÂØºÂÖ•Ôºå‰Ω†‰ªçÁÑ∂ÂèØ‰ª•ÁªßÁª≠ÁºñËæëÊ≠£Êñá„ÄÇ")).toBeInTheDocument();
    expect(screen.getByLabelText("‰ΩúÂìÅÂêç")).toHaveValue("ÈïøÁØá");
  });

  it("shows import diagnostics and enters the reader for a 3.5 MiB novel file", async () => {
    const deviceCache = new IndexedDbReadingCache();
    await deviceCache.remove("large-file-session");
    const content = makeChineseText(Math.floor(3.5 * 1024 * 1024));
    const cloudManifest: SourceManifest = {
      sourceId: "large-file-source",
      sourceKind: "pasted_text",
      contentHash: "e".repeat(64),
      segmentationVersion: 3,
      paragraphCount: 5,
      cloudSync: {
        enabled: true,
        provider: "r2",
        objectKey: "private/sources/large-file-source/source.txt",
        manifestObjectKey: "private/sources/large-file-source/manifest.json",
        sizeBytes: new Blob([content]).size,
        mimeType: "text/plain; charset=utf-8"
      }
    };
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ sourceManifest: cloudManifest })));
    const callTool = vi.fn(async (name: string, args: Record<string, any>) => {
      if (name === "start_reading_session") {
        return {
          structuredContent: {
            session: {
              id: "large-file-session",
              title: "Â§ßÊñá‰ª∂ÂØºÂÖ•",
              type: "novel",
              status: "active",
              userCurrentPosition: { kind: "paragraph", index: 1, total: 5, label: "Á¨¨ 1 ÊÆµ" },
              assistantSyncedPosition: null,
              liveReadingEnabled: false,
              sourceManifest: null,
              createdAt: "2026-06-27T00:00:00.000Z",
              updatedAt: "2026-06-27T00:00:00.000Z",
              lastReadAt: "2026-06-27T00:00:00.000Z"
            }
          }
        };
      }
      if (name === "set_source_manifest") {
        return { structuredContent: { sourceManifest: args.sourceManifest } };
      }
      return { structuredContent: {} };
    });
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: { recentSessions: [], sourceEndpointBase: "https://worker.example.test/source/secret" },
        callTool,
        requestDisplayMode: vi.fn(),
        setWidgetState: vi.fn()
      }
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ }));
    fireEvent.change(screen.getByLabelText("‰∏ä‰º† TXT / Markdown"), {
      target: { files: [new File([content], "Â§ßÊñá‰ª∂ÂØºÂÖ•.txt", { type: "text/plain" })] }
    });

    expect(await screen.findByText("ÂØºÂÖ•ËØäÊñ≠")).toBeInTheDocument();
    expect(await screen.findByText(/Èò∂ÊÆµÔºöËØªÂèñÂÆåÊàê/)).toBeInTheDocument();
    expect(screen.getByLabelText("‰ΩúÂìÅÂêç")).toHaveValue("Â§ßÊñá‰ª∂ÂØºÂÖ•");
    expect(screen.getByText(/Êñá‰ª∂ÔºöÂ§ßÊñá‰ª∂ÂØºÂÖ•.txt/)).toBeInTheDocument();
    expect(screen.getByText(/sourceEndpointBaseÔºöpresent/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ËøõÂÖ•ÈòÖËØªÂ∞èÁ™ù" }));

    expect(await screen.findByText(/Á¨¨ 1 È°µ \/ ÂÖ± \d+ È°µ/)).toBeInTheDocument();
    expect(screen.getByText(content.slice(0, 20), { exact: false })).toBeInTheDocument();
    expect(await deviceCache.get("large-file-session")).toMatchObject({
      metadata: {
        sourceManifest: expect.objectContaining({
          cloudSync: expect.objectContaining({ enabled: true })
        })
      }
    });
    await deviceCache.remove("large-file-session");
  });

  it("keeps a newly imported book when an older bookshelf response arrives late", async () => {
    const oldBook = bookshelfBundle(
      "existing-session",
      "Â∑≤ÁªèÂú®‰π¶Êû∂ÈáåÁöÑ‰π¶",
      2,
      "light_chat",
      manifest("existing-source", "a")
    );
    let resolveBookshelf: ((value: unknown) => void) | undefined;
    const delayedBookshelf = new Promise((resolve) => {
      resolveBookshelf = resolve;
    });
    const uploadedManifest: SourceManifest = {
      ...manifest("new-source", "b"),
      paragraphCount: 2,
      cloudSync: {
        enabled: true,
        provider: "r2",
        objectKey: "private/sources/new-source/source.txt",
        manifestObjectKey: "private/sources/new-source/manifest.json",
        sizeBytes: 32,
        mimeType: "text/plain; charset=utf-8"
      }
    };
    const newSession = bookshelfBundle(
      "new-session",
      "ÂàöÂàöÂØºÂÖ•ÁöÑÊñ∞‰π¶",
      1,
      "light_chat",
      uploadedManifest
    ).session;
    newSession.sourceManifest = null;
    const callTool = vi.fn(async (name: string, args: Record<string, any>) => {
      if (name === "get_novel_bookshelf") return await delayedBookshelf;
      if (name === "start_reading_session") {
        return { structuredContent: { session: newSession } };
      }
      if (name === "upload_cloud_source") {
        return {
          structuredContent: {
            uploaded: true,
            sessionId: args.sessionId,
            sourceId: uploadedManifest.sourceId,
            contentHash: uploadedManifest.contentHash,
            paragraphCount: uploadedManifest.paragraphCount,
            cloudSync: uploadedManifest.cloudSync
          },
          _meta: { sourceManifest: uploadedManifest }
        };
      }
      if (name === "set_source_manifest") {
        return { structuredContent: { sourceManifest: args.sourceManifest } };
      }
      return { structuredContent: {} };
    });
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: { recentSessions: [oldBook] },
        callTool,
        setWidgetState: vi.fn()
      }
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ }));
    fireEvent.change(screen.getByLabelText("‰ΩúÂìÅÂêç"), { target: { value: "ÂàöÂàöÂØºÂÖ•ÁöÑÊñ∞‰π¶" } });
    fireEvent.change(screen.getByLabelText("Â∞èËØ¥Ê≠£Êñá"), {
      target: { value: "Êñ∞‰π¶Á¨¨‰∏ÄÈ°µ„ÄÇ\n\nÊñ∞‰π¶Á¨¨‰∫åÈ°µ„ÄÇ" }
    });
    fireEvent.click(screen.getByRole("button", { name: "ËøõÂÖ•ÈòÖËØªÂ∞èÁ™ù" }));

    expect(await screen.findByText("Êñ∞‰π¶Á¨¨‰∏ÄÈ°µ„ÄÇ")).toBeInTheDocument();
    resolveBookshelf?.({
      structuredContent: { bookshelfSessions: [oldBook], recentSessions: [oldBook] }
    });
    await waitFor(() => {
      expect(callTool).toHaveBeenCalledWith("get_novel_bookshelf", {});
    });
    fireEvent.click(screen.getByRole("button", { name: "ËøîÂõû‰∏ä‰∏ÄÈ°µ" }));

    expect(await screen.findByText("ÂàöÂàöÂØºÂÖ•ÁöÑÊñ∞‰π¶")).toBeInTheDocument();
    expect(screen.getByText("Â∑≤ÁªèÂú®‰π¶Êû∂ÈáåÁöÑ‰π¶")).toBeInTheDocument();
  });

  it("reports an empty decoded novel file instead of creating a blank reader", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ }));

    fireEvent.change(screen.getByLabelText("‰∏ä‰º† TXT / Markdown"), {
      target: { files: [new File(["   \n\t"], "Á©∫Êñá‰ª∂.txt", { type: "text/plain" })] }
    });

    expect(
      await screen.findByText("ÊñáÊ°£Ëß£Êûê‰∏∫Á©∫ÔºõÂ¶ÇÊûú EPUB Â∏¶ÊúâÂä†ÂØÜÔºåËØ∑Êç¢Êó†Âä†ÂØÜÁâàÊú¨ÊàñËΩ¨Êàê TXT„ÄÇ")
    ).toBeInTheDocument();
    expect(screen.getByText("ÂØºÂÖ•ËØäÊñ≠")).toBeInTheDocument();
    expect(screen.getByText(/Èò∂ÊÆµÔºöÂ§±Ë¥•/)).toBeInTheDocument();
  });

  it("rejects novel files larger than 5 MiB", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ }));

    fireEvent.change(screen.getByLabelText("‰∏ä‰º† TXT / Markdown"), {
      target: {
        files: [new File([new Uint8Array(5 * 1024 * 1024 + 1)], "Â§™Èïø‰∫Ü.txt", { type: "text/plain" })]
      }
    });

    expect(await screen.findByText("ÊñáÊ°£Ë∂ÖËøá 5 MBÔºåËØ∑ÊãÜÂàÜÂêéÂÜçÂØºÂÖ•„ÄÇ")).toBeInTheDocument();
    expect(screen.getByLabelText("Â∞èËØ¥Ê≠£Êñá")).toHaveValue("");
  });

  it("enters the novel reader and reports an error when IndexedDB cannot save the new book", async () => {
    const cacheWrite = vi
      .spyOn(IndexedDbReadingCache.prototype, "put")
      .mockRejectedValueOnce(new Error("quota exceeded"));
    const callTool = vi.fn(async (name: string) => {
      if (name === "start_reading_session") {
        return {
          structuredContent: {
            session: {
              id: "cache-write-failure-session",
              title: "ÁºìÂ≠òÂÜôÂÖ•ÊµãËØï",
              type: "novel",
              status: "active",
              userCurrentPosition: { kind: "paragraph", index: 1, total: 1, label: "Á¨¨ 1 ÊÆµ" },
              assistantSyncedPosition: null,
              liveReadingEnabled: false,
              sourceManifest: null,
              createdAt: "2026-06-27T00:00:00.000Z",
              updatedAt: "2026-06-27T00:00:00.000Z",
              lastReadAt: "2026-06-27T00:00:00.000Z"
            }
          }
        };
      }
      if (name === "upload_cloud_source") {
        throw new Error("cloud unavailable");
      }
      if (name === "set_source_manifest") {
        return { structuredContent: {} };
      }
      return { structuredContent: {} };
    });
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: { recentSessions: [] },
        callTool,
        setWidgetState: vi.fn()
      }
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ }));
    fireEvent.change(screen.getByLabelText("‰ΩúÂìÅÂêç"), { target: { value: "ÁºìÂ≠òÂÜôÂÖ•ÊµãËØï" } });
    fireEvent.change(screen.getByLabelText("Â∞èËØ¥Ê≠£Êñá"), {
      target: { value: "ÁºìÂ≠òÂ§±Ë¥•Êó∂‰ªçÂ∫îËøõÂÖ•ÈòÖËØªÈ°µ„ÄÇ" }
    });
    fireEvent.click(screen.getByLabelText("Âú®Êú¨ËÆæÂ§áËÆ∞‰ΩèËøôÊú¨‰π¶"));
    fireEvent.click(screen.getByRole("button", { name: "ËøõÂÖ•ÈòÖËØªÂ∞èÁ™ù" }));

    expect(await screen.findByText("ÁºìÂ≠òÂ§±Ë¥•Êó∂‰ªçÂ∫îËøõÂÖ•ÈòÖËØªÈ°µ„ÄÇ")).toBeInTheDocument();
    expect(await screen.findByText(/Êú¨ËÆæÂ§áÊ≠£ÊñáÁºìÂ≠òÂÜôÂÖ•Â§±Ë¥•/)).toBeInTheDocument();
    cacheWrite.mockRestore();
  });

  it("includes the current paragraph in the follow-up when model-context sync is unavailable", async () => {
    const visualViewport = new EventTarget() as VisualViewport;
    Object.defineProperty(visualViewport, "height", {
      configurable: true,
      value: 900
    });
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: visualViewport
    });
    const callTool = vi.fn(async (name: string, args: Record<string, any>) => {
      if (name === "start_reading_session") {
        return {
          structuredContent: {
            session: {
              id: "session-1",
              title: "ÊµãËØïÂ∞èËØ¥",
              type: "novel",
              status: "active",
              userCurrentPosition: {
                kind: "paragraph",
                index: 1,
                total: 1,
                label: "Á¨¨ 1 ÊÆµ"
              },
              assistantSyncedPosition: null,
              liveReadingEnabled: false,
              createdAt: "2026-06-22T00:00:00.000Z",
              updatedAt: "2026-06-22T00:00:00.000Z",
              lastReadAt: "2026-06-22T00:00:00.000Z"
            }
          }
        };
      }
      if (name === "upload_cloud_source") {
        const sourceManifest = {
          sourceId: "bridge-source",
          sourceKind: "pasted_text" as const,
          contentHash: "a".repeat(64),
          segmentationVersion: 1,
          paragraphCount: 1,
          cloudSync: {
            enabled: true,
            provider: "r2" as const,
            objectKey: "private/sources/bridge-source/source.txt"
          }
        };
        return {
          structuredContent: {
            uploaded: true,
            sessionId: args.sessionId,
            sourceId: "bridge-source",
            contentHash: "a".repeat(64),
            paragraphCount: 1,
            cloudSync: { enabled: true, provider: "r2" }
          },
          _meta: { sourceManifest }
        };
      }
      if (name === "send_current_context") {
        return {
          structuredContent: {
            context: {
              title: "ÊµãËØïÂ∞èËØ¥",
              position: args.position,
              currentText: args.currentText
            }
          }
        };
      }
      if (name === "set_source_manifest") {
        return {
          structuredContent: {
            sourceManifest: args.sourceManifest
          }
        };
      }
      return { structuredContent: {} };
    });
    const sendFollowUpMessage = vi.fn();
    const requestDisplayMode = vi.fn().mockResolvedValue(undefined);
    const setWidgetState = vi.fn();
    Object.defineProperty(window, "openai", {
      configurable: true,
      value: {
        toolOutput: { recentSessions: [] },
        callTool,
        sendFollowUpMessage,
        requestDisplayMode,
        setWidgetState
      }
    });

    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Â∞èËØ¥ÂÖ±ËØª/ }));
    fireEvent.change(screen.getByLabelText("‰ΩúÂìÅÂêç"), { target: { value: "ÊµãËØïÂ∞èËØ¥" } });
    fireEvent.change(screen.getByPlaceholderText("Á≤òË¥¥ TXT Êàñ Markdown ÊñáÊú¨"), {
      target: { value: "ËøôÊòØ GPT ÂøÖÈ°ªÁúãÂà∞ÁöÑÂΩìÂâçÊÆµËêΩ„ÄÇ" }
    });
    fireEvent.click(screen.getByRole("button", { name: "ËøõÂÖ•ÈòÖËØªÂ∞èÁ™ù" }));
    await screen.findByText("ËøôÊòØ GPT ÂøÖÈ°ªÁúãÂà∞ÁöÑÂΩìÂâçÊÆµËêΩ„ÄÇ");
    await waitFor(() => {
      expect(callTool).toHaveBeenCalledWith(
        "set_source_manifest",
        expect.objectContaining({
          sessionId: "session-1",
          sourceManifest: expect.objectContaining({
            sourceKind: "pasted_text",
            contentHash: expect.stringMatching(/^[a-f0-9]{64}$/),
            segmentationVersion: 1,
            paragraphCount: 1
          })
        })
      );
      expect(requestDisplayMode).not.toHaveBeenCalledWith({ mode: "fullscreen" });
      expect(screen.getByRole("button", { name: "ÂÖ®Â±èÈòÖËØª" })).toBeInTheDocument();
      expect(setWidgetState).toHaveBeenCalledWith(
        expect.objectContaining({
          screen: "novel",
          sessionId: "session-1",
          positionIndex: 1
        })
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "ÂÖ®Â±èÈòÖËØª" }));
    await waitFor(() => {
      expect(requestDisplayMode).toHaveBeenCalledWith({ mode: "fullscreen" });
    });
    expect(screen.getByRole("button", { name: "ÂÖ®Â±èÈòÖËØª" })).toBeInTheDocument();
    window.dispatchEvent(
      new CustomEvent("openai:host-context-changed", {
        detail: {
          displayMode: "fullscreen",
          availableDisplayModes: ["inline", "pip", "fullscreen"]
        }
      })
    );
    expect(await screen.findByRole("button", { name: "ÈÄÄÂá∫ÂÖ®Â±è" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ÊÇ¨ÊµÆÈòÖËØª" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ÊÇ¨ÊµÆÈòÖËØª" }));
    await waitFor(() => {
      expect(requestDisplayMode).toHaveBeenCalledWith({ mode: "pip" });
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "ÈÄÄÂá∫ÂÖ®Â±è" }).closest("main")).toHaveClass(
        "reader-immersive"
      );
    });
    Object.defineProperty(visualViewport, "height", {
      configurable: true,
      value: 520
    });
    visualViewport.dispatchEvent(new Event("resize"));
    expect(requestDisplayMode).not.toHaveBeenCalledWith({ mode: "inline" });
    fireEvent.click(screen.getByRole("button", { name: "ÈÄÄÂá∫ÂÖ®Â±è" }));
    await waitFor(() => {
      expect(requestDisplayMode).toHaveBeenCalledWith({ mode: "inline" });
    });
    window.dispatchEvent(
      new CustomEvent("openai:host-context-changed", {
        detail: {
          displayMode: "inline",
          availableDisplayModes: ["inline", "pip", "fullscreen"]
        }
      })
    );
    expect(await screen.findByRole("button", { name: "ÂÖ®Â±èÈòÖËØª" })).toBeInTheDocument();
    expect(screen.getByText("ËøôÊòØ GPT ÂøÖÈ°ªÁúãÂà∞ÁöÑÂΩìÂâçÊÆµËêΩ„ÄÇ")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ÂíåRowanÂÖ±ËØª" }));

    await waitFor(() => {
      expect(callTool).toHaveBeenCalledWith(
        "send_current_context",
        expect.objectContaining({
          sourceContext: expect.objectContaining({
            contentHash: expect.stringMatching(/^[a-f0-9]{64}$/),
            segmentationVersion: 1,
            paragraphCount: 1
          })
        })
      );
      expect(sendFollowUpMessage).toHaveBeenCalledWith({
        prompt: expect.stringContaining("ÊÉ≥Âíå‰Ω†‰∏ÄËµ∑ËÅäËÅä"),
        scrollToBottom: true
      });
      const prompt = String(sendFollowUpMessage.mock.calls.at(-1)?.[0]?.prompt ?? "");
      expect(prompt).toContain("ËøôÊòØ GPT ÂøÖÈ°ªÁúãÂà∞ÁöÑÂΩìÂâçÊÆµËêΩ„ÄÇ");
      expect(prompt).toContain("ÂÖºÂÆπÊ®°ÂºèÊú¨È°µËäÇÈÄâ");
      expect(
        requestDisplayMode.mock.calls.filter(([input]) => input.mode === "pip")
      ).toHaveLength(1);
    });
  });

  it("sends the explicit page reply to ChatGPT without asking for a tool writeback", async () => {
    const callTool = vi.fn(async (name: string, args: Record<string, any>) => {
      if (name === "start_reading_session") {
        return {
          structuredContent: {
            session: {
              id: "session-no-dock",
              title: "No Dock Book",
              type: "novel",
              status: "active",
              userCurrentPosition: { kind: "paragraph", index: 1, total: 1, label: "√ß¬¨¬¨ 1 √¶¬Æ¬µ" },
              assistantSyncedPosition: { kind: "paragraph", index: 1, total: 1, label: "√ß¬¨¬¨ 1 √¶¬Æ¬µ" },
              liveReadingEnabled: false,
              sessionPreferences: {
                readingCommentMode: "reaction_only",
                commentLength: "short",
                allowDeepAnalysisByDefault: false,
                liveReadingStyle: "danmaku",
                autoSaveCompanionComments: false
              },
              createdAt: "2026-06-22T00:00:00.000Z",
              updatedAt: "2026-06-22T00:00:00.000Z",
              lastReadAt: "2026-06-22T00:00:00.000Z"
            }
          }
        };
      }
      if (name === "upload_cloud_source") {
        return {
          structuredContent: {
            uploaded: true,
            sessionId: args.sessionId,
            sourceId: "no-dock-source",
            contentHash: "c".repeat(64),
            paragraphCount: 1,
            cloudSync: { enabled: true, provider: "r2" }
          },
          _meta: {
            sourceManifest: {
              sourceId: "no-dock-source",
              sourceKind: "pasted_text",
              contentHash: "c".repeat(64),
              segmentationVersion: 1,
              paragraphCount: 1,
              cloudSync: { enabled: true, provider: "r2", objectKey: "private/sources/no-dock-source/source.txt" }
            }
          }
        };
      }
      if (name === "set_source_manifest") {
        return { structuredContent: { sourceManifest: args.sourceManifest } };
      }
      if (name === "send_current_context") {
        return {
          structuredContent: {
    ﬂ≠˚“⁄$z{-ÆÈ‹j◊ù–¢vóB7ñÊ47W'&VÁD6ˆÁFWáBá∞¢6ˆÁFWáB¿¢÷W76vU&ˆ◊C¢&ˆ◊B¿¢f∆∆&6¥÷W76vU&ˆ◊C¢∞¢&ˆ◊B¿¢Xâ.{´˛XÈ˛ih~˚…Æ(	¬G∑6V∆V7FVEFWáBÁG&ñ“Çóﬁ(	÷ ¢“Ê¶ˆñ‚Ç%∆‚"í¿¢WFFT÷ˆFVƒ6ˆÁFWáB¿¢6VÊD÷W76vS¢6¥6ÜDwB¿¢67&ˆ∆≈FÙ&˜GFˆ”¢G'VP¢“ì∞¢6WEFˆ7BÇ.X˙Æh®Æã˘ûX˙^Y(ŒK⁄y®NôzÓö)éX˘{πûK®e&˜vÓ8""ì∞¢“fñÊ∆«í∞¢6WE7ñÊ5&WVW7Dñ‰f∆ñváBÜf«6Rì∞¢–¢–†¢7ñÊ2gVÊ7Fñˆ‚7F'DgV∆ƒ6F6ÖWá&V'Vñ«CÛ¢&WGW&ÂGóS«GóVˆb'Vñ∆E7ñÊ4&F6ÜW3‚í∞¢ñbÇ6W76ñˆ‰'VÊF∆Rí&WGW&„∞¢ñbá7ñÊ4¶ˆ%&VbÊ7W'&VÁBí&WGW&„∞¢ñbÇ∆∆˜tWFˆ÷Fñ57ñÊ2Ç'&ÊvU˜7ñÊ2"íí&WGW&„∞¢6ˆÁ7BW6W$ñÊFWÇ“6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚ÊñÊFWÉ∞¢6ˆÁ7B76ó7FÁDñÊFWÇ“6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚Ê76ó7FÁE7ñÊ6VE˜6óFñˆ„ÚÊñÊFWÇÛÚ∞¢6ˆÁ7B&F6ÜW2–¢&V'Vñ«BÛ¢'Vñ∆E7ñÊ4&F6ÜW2á∞¢6áVÊ∑2¿¢&ÊvU7F'C¢76ó7FÁDñÊFWÇ≤¿¢&ÊvTVÊC¢W6W$ñÊFWÇ¿¢ñDf7F˜'ì¢Ü˜&FñÊ¬í”‚G∑6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñG““G¥FFRÊÊ˜rÇó““G∂˜&FñÊ«÷ ¢“ì∞¢6ˆÁ7B¶ˆ#¢&VFñÊu7ñÊ4¶ˆ"“∞¢6W76ñˆ‰ñC¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¿¢FóF∆S¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁFóF∆R¿¢GóS¢&Ê˜fV¬"¿¢÷ˆFS¢'&ÊvU˜7ñÊ2"¿¢F&vWE˜6óFñˆ„¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚¿¢6ˆÊfó&÷VEFá&˜VvÉ¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚Ê76ó7FÁE7ñÊ6VE˜6óFñˆ‚¿¢&F6ÜW2¿¢7FófT&F6ÑñÊFWÉ¢¿¢7&VFVDC¢ÊWrFFRÇíÁFÙï4ı7G&ñÊrÇê¢”∞¢6WE7ñÊ46Üˆñ6T˜V‚Üf«6Rì∞¢7F˜&U7ñÊ4¶ˆ"Ü¶ˆ"ì∞¢vóB66ÜRÁWE7ñÊ4¶ˆ"Ü¶ˆ"íÊ6F6ÇÇÇí”‚VÊFVfñÊVBì∞¢vóB6VÊE7ñÊ4&F6ÇÜ¶ˆ"ì∞¢–†¢7ñÊ2gVÊ7Fñˆ‚6VÊE7ñÊ4&F6ÇÜ¶ˆ#¢&VFñÊu7ñÊ4¶ˆ"í∞¢6ˆÁ7B&F6Ç“vWD7FófT&F6ÇÜ¶ˆ"ì∞¢ñbÇ&F6Çí&WGW&„∞¢6ˆÁ7BW&÷ó76ñˆ‚“6ÜV6µ6˜W&6U7ñÊ5W&÷ó76ñˆ‚á∞¢÷ˆFS¢¶ˆ"Ê÷ˆFR¿¢6˜W&6Tfñ∆&ñ∆óGê¢“ì∞¢ñbÇW&÷ó76ñˆ‚Ê∆∆˜vVBí∞¢6WEFˆ7Bá6˜W&6U7ñÊ4&∆ˆ6∂VD÷W76vRá6˜W&6Tfñ∆&ñ∆óGííì∞¢&WGW&„∞¢–¢6ˆÁ7B6˜W&6T6ˆÁFWáB“vWE6˜W&6T6ˆÁFWáBá6W76ñˆ‰'VÊF∆SÚÁ6W76ñˆ‚Á6˜W&6T÷ÊñfW7Bì∞¢G'í∞¢vóB6∆≈Fˆˆ¬Ç'6VÊEˆ7W'&VÁEˆ6ˆÁFWáB"¬∞¢6W76ñˆ‰ñC¢¶ˆ"Á6W76ñˆ‰ñB¿¢&Wfñ˜W57ñÊ6VE˜6óFñˆ„¢¶ˆ"Ê6ˆÊfó&÷VEFá&˜VvÇ¿¢7W'&VÁE˜6óFñˆ„¢¶ˆ"ÁF&vWE˜6óFñˆ‚¿¢6ˆÁFWáE&ÊvS¢≤7F'C¢&F6ÇÁ&ÊvU7F'B¬VÊC¢&F6ÇÁ&ÊvTVÊB“¿¢ñÊ6«VFVEFWáC¢&F6ÇÁFWáB¿¢W6W$Ê˜FS¢'Vñ∆D&F6ÖW6W$Ê˜FRÜ¶ˆ"¬&F6Çí¿¢‚‚‚á6˜W&6T6ˆÁFWáBÚ≤6˜W&6T6ˆÁFWáB“¢∑“í¿¢÷ˆFS¢'&ÊvU˜7ñÊ2"¿¢&F6É¢∞¢ñC¢&F6ÇÊñB¿¢˜&FñÊ√¢&F6ÇÊ˜&FñÊ¬¿¢F˜F√¢&F6ÇÁF˜Fƒ&F6ÜW2¿¢&ÊvU7F'C¢&F6ÇÁ&ÊvU7F'B¿¢&ÊvTVÊC¢&F6ÇÁ&ÊvTVÊB¿¢Ü4÷˜&S¢&F6ÇÊó4fñÊ¿¢–¢“ì∞¢vóB6¥6ÜDwBÜ'Vñ∆D&F6Ñ6ÜD÷W76vRÜ¶ˆ"¬&F6Çí¬≤67&ˆ∆≈FÙ&˜GFˆ”¢f«6R“ì∞¢6ˆÁ7B6VÁB“÷&¥&F6Ö6VÁBÜ¶ˆ"¬&F6ÇÊñBì∞¢7F˜&U7ñÊ4¶ˆ"á6VÁBì∞¢vóB66ÜRÁWE7ñÊ4¶ˆ"á6VÁBíÊ6F6ÇÇÇí”‚VÊFVfñÊVBì∞¢“6F6Ç∞¢6ˆÁ7Bfñ∆VB“÷&¥&F6Ñfñ∆VBÜ¶ˆ"¬&F6ÇÊñBì∞¢7F˜&U7ñÊ4¶ˆ"Üfñ∆VBì∞¢vóB66ÜRÁWE7ñÊ4¶ˆ"Üfñ∆VBíÊ6F6ÇÇÇí”‚VÊFVfñÊVBì∞¢–¢–†¢7ñÊ2gVÊ7Fñˆ‚6ˆÊfó&’7ñÊ4&F6ÇÇí∞¢ñbÇ7ñÊ4¶ˆ"«¬6W76ñˆ‰'VÊF∆Rí&WGW&„∞¢6ˆÁ7B&F6Ç“vWD7FófT&F6Çá7ñÊ4¶ˆ"ì∞¢ñbÇ&F6Ç«¬&F6ÇÁ7FGW2”“'6VÁB÷vóFñÊr÷6ˆÊfó&÷Fñˆ‚"í&WGW&„∞¢6ˆÁ7B6ˆÊfó&÷VE˜6óFñˆ‚“÷∂U˜6óFñˆ‚Ü&F6ÇÁ&ÊvTVÊB¬6áVÊ∑2Ê∆VÊwFÇì∞¢ñbá7ñÊ4¶ˆ"Ê÷ˆFR”“'&V6VÁEˆˆÊ«í"í∞¢vóB6∆≈Fˆˆ¬Ç&6ˆÊfó&’ˆ76ó7FÁE˜7ñÊ6VE˜˜6óFñˆ‚"¬∞¢6W76ñˆ‰ñC¢7ñÊ4¶ˆ"Á6W76ñˆ‰ñB¿¢6ˆÊfó&÷VE˜6óFñˆ‚¿¢&F6ÑñC¢&F6ÇÊñB¿¢˜W&Fñˆ‰ñC¢6ˆÊfó&““G∂&F6ÇÊñG÷ ¢“ì∞¢–¢6ˆÁ7B6ˆÊfó&÷VB“÷&¥&F6Ñ6ˆÊfó&÷VBá7ñÊ4¶ˆ"¬&F6ÇÊñBì∞¢ñbá7ñÊ4¶ˆ"Ê÷ˆFR”“'&V6VÁEˆˆÊ«í"í∞¢6WE6W76ñˆ‰'VÊF∆Rá∞¢‚‚Á6W76ñˆ‰'VÊF∆R¿¢6W76ñˆ„¢∞¢‚‚Á6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚¿¢76ó7FÁE7ñÊ6VE˜6óFñˆ„¢6ˆÊfó&÷VE˜6óFñˆ‚¿¢WFFVDC¢ÊWrFFRÇíÁFÙï4ı7G&ñÊrÇê¢–¢“ì∞¢–¢ñbÜ&F6ÇÊó4fñÊ¬í∞¢ñbÜ6ˆÊfó&÷VBÊ÷ˆFR””“&∆ófU˜&VFñÊr"í∞¢6∆V%7ñÊ4¶ˆ%7FFRÇì∞¢vóB66ÜRÁ&V÷˜fU7ñÊ4¶ˆ"á7ñÊ4¶ˆ"Á6W76ñˆ‰ñBíÊ6F6ÇÇÇí”‚VÊFVfñÊVBì∞¢6WEFˆ7BÜ[{.zÓäÍE&˜vÓä˚æXãz ¬G∂&F6ÇÁ&ÊvTVÊG“ö^8&ì∞¢&WGW&„∞¢–¢6ˆÁ7Bf˜&÷ƒ÷ˆFR“6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚Á6W76ñˆÂ&VfW&VÊ6W2Á&VFñÊt6ˆ÷÷VÁD÷ˆFS∞¢6ˆÁ7Bf˜&÷ƒ∆VÊwFÇ“6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚Á6W76ñˆÂ&VfW&VÊ6W2Ê6ˆ÷÷VÁD∆VÊwFÉ∞¢6ˆÁ7Bf˜&÷ƒ˜W&Fñˆ‰ñB“6F6Ç◊W÷6ˆ÷÷VÁB“G∂&F6ÇÊñG÷∞¢6ˆÁ7B&ˆ◊B–¢6ˆÊfó&÷VBÁGóR””“&Ê˜fV¬ ¢Ú'Vñ∆Df˜&÷≈&VFñÊu&ˆ◊BÜ6ˆÊfó&÷VB¬∞¢÷ˆFS¢f˜&÷ƒ÷ˆFR¿¢∆VÊwFÉ¢f˜&÷ƒ∆VÊwFÇ¿¢˜W&Fñˆ‰ñC¢f˜&÷ƒ˜W&Fñˆ‰ñ@¢“ê¢¢'Vñ∆E&VFñÊt6ˆ÷÷VÁE&ˆ◊Bá∞¢6W76ñˆ‰ñC¢6ˆÊfó&÷VBÁ6W76ñˆ‰ñB¿¢÷ˆFS¢f˜&÷ƒ÷ˆFR¿¢∆VÊwFÉ¢f˜&÷ƒ∆VÊwFÇ¿¢FóF∆S¢6ˆÊfó&÷VBÁFóF∆R¿¢˜6óFñˆ„¢6ˆÊfó&÷VBÁF&vWE˜6óFñˆ‚¿¢7ñÊ6VE&ÊvS¢∞¢7F'C¢6ˆÊfó&÷VBÊ&F6ÜW5≥”ÚÁ&ÊvU7F'BÛÚ&F6ÇÁ&ÊvTVÊB¿¢VÊC¢&F6ÇÁ&ÊvTVÊ@¢“¿¢6˜W&6S¢&6F6Ö˜Wˆ6ˆ◊∆WFR"¿¢˜W&Fñˆ‰ñC¢f˜&÷ƒ˜W&Fñˆ‰ñ@¢“ì∞¢fˆñB6¥6ÜDwBá&ˆ◊B¬≤67&ˆ∆≈FÙ&˜GFˆ”¢f«6R“íÊ6F6ÇÇÇí”‚∞¢6WEFˆ7BÇ.j⁄>[»˛X[ä˚æYπÓ[©Nk*i»ûX˘òhâX©˛˚»Œä˚~òxﬁä˘^8""ì∞¢“ì∞¢6∆V%7ñÊ4¶ˆ%7FFRÇì∞¢vóB66ÜRÁ&V÷˜fU7ñÊ4¶ˆ"á7ñÊ4¶ˆ"Á6W76ñˆ‰ñBíÊ6F6ÇÇÇí”‚VÊFVfñÊVBì∞¢6WEFˆ7BÇ%&˜vÓã˚ﬁKàÆK⁄YZn˚»ŒX˙˛K∫^j⁄>[»˛ôöÆä˚æK®n8""ì∞¢&WGW&„∞¢–¢7F˜&U7ñÊ4¶ˆ"Ü6ˆÊfó&÷VBì∞¢vóB66ÜRÁWE7ñÊ4¶ˆ"Ü6ˆÊfó&÷VBíÊ6F6ÇÇÇí”‚VÊFVfñÊVBì∞¢vóB6VÊE7ñÊ4&F6ÇÜ6ˆÊfó&÷VBì∞¢–†¢7ñÊ2gVÊ7Fñˆ‚6VÊE&V6VÁDÊ˜fVƒ6ˆÁFWáBÇí∞¢ñbÇ6W76ñˆ‰'VÊF∆Rí&WGW&„∞¢ñbÇ∆∆˜tWFˆ÷Fñ57ñÊ2Ç'&V6VÁEˆˆÊ«í"íí&WGW&„∞¢6ˆÁ7BVÊB“6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚ÊñÊFWÉ∞¢6ˆÁ7B7F'B“÷FÇÊ÷ÇÉ¬VÊB“Bì∞¢6ˆÁ7BFWáB“6áVÊ∑0¢Á6∆ñ6Rá7F'B“¬VÊBê¢Ê÷ÇÜ6áVÊ≤¬ˆfg6WBí”‚8	z ¬G∑7F'B≤ˆfg6WG“ö^8	∆‚G∂6áVÊ∑÷ê¢Ê¶ˆñ‚Ç%∆Â∆‚"ì∞¢6WE7ñÊ46Üˆñ6T˜V‚Üf«6Rì∞¢vóB6¥6ÜDwBÄ¢'Vñ∆E&V6VÁDˆÊ«ï&ˆ◊Bá∞¢6W76ñˆ‰ñC¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¿¢FóF∆S¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁFóF∆R¿¢&ÊvU7F'C¢7F'B¿¢&ÊvTVÊC¢VÊB¿¢FWáB¿¢÷ˆFS¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚Á6W76ñˆÂ&VfW&VÊ6W2Á&VFñÊt6ˆ÷÷VÁD÷ˆFR¿¢∆VÊwFÉ¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚Á6W76ñˆÂ&VfW&VÊ6W2Ê6ˆ÷÷VÁD∆VÊwFÇ¿¢˜W&Fñˆ‰ñC¢7&VFT6∆ñVÁDñBÇê¢“í¿¢≤67&ˆ∆≈FÙ&˜GFˆ”¢f«6R–¢ì∞¢–†¢7ñÊ2gVÊ7Fñˆ‚6Ê6Vƒ7W'&VÁE7ñÊ2Çí∞¢6WE7ñÊ46Üˆñ6T˜V‚Üf«6Rì∞¢ñbÇ7ñÊ4¶ˆ"í&WGW&„∞¢6ˆÁ7B6Ê6V∆∆VB“6Ê6V≈7ñÊ4¶ˆ"á7ñÊ4¶ˆ"ì∞¢6∆V%7ñÊ4¶ˆ%7FFRÇì∞¢vóB66ÜRÁWE7ñÊ4¶ˆ"Ü6Ê6V∆∆VBíÊ6F6ÇÇÇí”‚VÊFVfñÊVBì∞¢–†¢6ˆÁ7B6VÊD∆ófU&VFñÊr“W6T6∆∆&6≤Ä¢7ñÊ2ÜñÊFWÉ¢ÁV÷&W"í”‚∞¢ñbÇ6W76ñˆ‰'VÊF∆R«¬6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁGóR”“&Ê˜fV¬"«¬7ñÊ4¶ˆ"í&WGW&„∞¢6ˆÁ7B6W76ñˆ‚“6W76ñˆ‰'VÊF∆RÁ6W76ñˆ„∞¢ñbÄ¢6W76ñˆ‚Ê76ó7FÁE7ñÊ6VE˜6óFñˆ„ÚÊ∂ñÊB””“6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚Ê∂ñÊBb`¢6W76ñˆ‚Ê76ó7FÁE7ñÊ6VE˜6óFñˆ‚ÊñÊFWÇ„“ñÊFWÄ¢í∞¢&WGW&„∞¢–¢6ˆÁ7BW&÷ó76ñˆ‚“6ÜV6µ6˜W&6U7ñÊ5W&÷ó76ñˆ‚á∞¢÷ˆFS¢&∆ófU˜&VFñÊr"¿¢6˜W&6Tfñ∆&ñ∆óGê¢“ì∞¢ñbÇW&÷ó76ñˆ‚Ê∆∆˜vVBí&WGW&„∞¢6ˆÁ7B÷ˆFR“6W76ñˆ‚Á6W76ñˆÂ&VfW&VÊ6W2Á&VFñÊt6ˆ÷÷VÁD÷ˆFS∞¢6ˆÁ7B∆VÊwFÇ“6W76ñˆ‚Á6W76ñˆÂ&VfW&VÊ6W2Ê6ˆ÷÷VÁD∆VÊwFÉ∞¢6ˆÁ7B˜W&Fñˆ‰ñB“'Vñ∆D∆ófU&VFñÊt˜W&Fñˆ‰ñBá6W76ñˆ‚ÊñB¬6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚Ê∂ñÊB¬ñÊFWÇ¬÷ˆFR¬∆VÊwFÇì∞¢6ˆÁ7B6˜W&6T6ˆÁFWáB“vWE6˜W&6T6ˆÁFWáBá6W76ñˆ‚Á6˜W&6T÷ÊñfW7Bì∞¢6ˆÁ7B7F'B“÷FÇÊ÷ÇÉ¬ñÊFWÇ“ì∞¢6ˆÁ7BFWáB“6áVÊ∑0¢Á6∆ñ6Rá7F'B“¬ñÊFWÇê¢Ê÷ÇÜ6áVÊ≤¬ˆfg6WBí”‚8	z ¬G∑7F'B≤ˆfg6WG“ö^8	∆‚G∂6áVÊ∑÷ê¢Ê¶ˆñ‚Ç%∆Â∆‚"ì∞¢6ˆÁ7B&F6Ç“∞¢ñC¢˜W&Fñˆ‰ñB¿¢˜&FñÊ√¢¿¢F˜Fƒ&F6ÜW3¢¿¢&ÊvU7F'C¢7F'B¿¢&ÊvTVÊC¢ñÊFWÇ¿¢6Ü&7FW$6˜VÁC¢FWáBÊ∆VÊwFÇ¿¢FWáB¿¢ó4fñÊ√¢G'VR¿¢˜fW'6ó¶VE&w&É¢f«6R¿¢7FGW3¢'VÊFñÊr"26ˆÁ7@¢”∞¢6ˆÁ7B¶ˆ#¢&VFñÊu7ñÊ4¶ˆ"“∞¢6W76ñˆ‰ñC¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¿¢FóF∆S¢6W76ñˆ‚ÁFóF∆R¿¢GóS¢&Ê˜fV¬"¿¢÷ˆFS¢&∆ófU˜&VFñÊr"¿¢F&vWE˜6óFñˆ„¢6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚¿¢6ˆÊfó&÷VEFá&˜VvÉ¢6W76ñˆ‚Ê76ó7FÁE7ñÊ6VE˜6óFñˆ‚¿¢&F6ÜW3¢∂&F6Ö“¿¢7FófT&F6ÑñÊFWÉ¢¿¢7&VFVDC¢ÊWrFFRÇíÁFÙï4ı7G&ñÊrÇê¢”∞¢G'í∞¢vóB6∆≈Fˆˆ¬Ç'6VÊEˆ7W'&VÁEˆ6ˆÁFWáB"¬∞¢6W76ñˆ‰ñC¢¶ˆ"Á6W76ñˆ‰ñB¿¢&Wfñ˜W57ñÊ6VE˜6óFñˆ„¢¶ˆ"Ê6ˆÊfó&÷VEFá&˜VvÇ¿¢7W'&VÁE˜6óFñˆ„¢¶ˆ"ÁF&vWE˜6óFñˆ‚¿¢6ˆÁFWáE&ÊvS¢≤7F'B¬VÊC¢ñÊFWÇ“¿¢ñÊ6«VFVEFWáC¢FWáB¿¢‚‚‚á6˜W&6T6ˆÁFWáBÚ≤6˜W&6T6ˆÁFWáB“¢∑“í¿¢÷ˆFS¢&∆ófU˜&VFñÊr"¿¢&F6É¢∞¢ñC¢&F6ÇÊñB¿¢˜&FñÊ√¢¿¢F˜F√¢¿¢&ÊvU7F'C¢7F'B¿¢&ÊvTVÊC¢ñÊFWÇ¿¢Ü4÷˜&S¢f«6P¢–¢“ì∞¢vóB6¥6ÜDwBÄ¢'Vñ∆D∆ófU&VFñÊu&ˆ◊Bá∞¢6W76ñˆ‰ñC¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¿¢FóF∆S¢6W76ñˆ‚ÁFóF∆R¿¢˜6óFñˆ„¢¶ˆ"ÁF&vWE˜6óFñˆ‚¿¢˜W&Fñˆ‰ñC¢&F6ÇÊñB¿¢&WVW7FVD÷ˆFS¢÷ˆFR¿¢&WVW7FVD∆VÊwFÉ¢∆VÊwFÄ¢“í¿¢≤67&ˆ∆≈FÙ&˜GFˆ”¢f«6R–¢ì∞¢6ˆÁ7B6VÁB“÷&¥&F6Ö6VÁBÜ¶ˆ"¬&F6ÇÊñBì∞¢7F˜&U7ñÊ4¶ˆ"á6VÁBì∞¢vóB66ÜRÁWE7ñÊ4¶ˆ"á6VÁBíÊ6F6ÇÇÇí”‚VÊFVfñÊVBì∞¢“6F6Ç∞¢6WEFˆ7BÇ.ã˘ûj ZÈÓi{nãy˛ä˚æk*i»ûX˘òhâX©˛8""ì∞¢–¢“¿¢∂6áVÊ∑2¬6W76ñˆ‰'VÊF∆R¬6˜W&6Tfñ∆&ñ∆óGí¬7ñÊ4¶ˆ%–¢ì∞†¢W6T∆ófU&VFñÊrá∞¢VÊ&∆VC¢f«6R¿¢W6W%˜6óFñˆ‰ñÊFWÉ¢6W76ñˆ‰'VÊF∆SÚÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚ÊñÊFWÇÛÚ¿¢ó567&ˆ∆∆ñÊs¢f«6R¿¢Ü5VÊFñÊt6ˆÊfó&÷Fñˆ„¢&ˆˆ∆V‚á7ñÊ4¶ˆ"í¿¢G&ñvvW$∂Wì¢6W76ñˆ‰'VÊF∆P¢Ú'Vñ∆D∆ófU&VFñÊt˜W&Fñˆ‰ñBÄ¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¿¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚Ê∂ñÊB¿¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚ÊñÊFWÇ¿¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚Á6W76ñˆÂ&VfW&VÊ6W2Á&VFñÊt6ˆ÷÷VÁD÷ˆFR¿¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚Á6W76ñˆÂ&VfW&VÊ6W2Ê6ˆ÷÷VÁD∆VÊwFÄ¢ê¢¢VÊFVfñÊVB¿¢Ü5VÊ6ˆÊfó&÷VDv†¢&ˆˆ∆V‚á6W76ñˆ‰'VÊF∆Ríb`¢á6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚ÊñÊFWÇ–¢á6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚Ê76ó7FÁE7ñÊ6VE˜6óFñˆ„ÚÊñÊFWÇÛÚí‡¢"í¿¢6˜W&6UfW&ñfñVC†¢6˜W&6Tfñ∆&ñ∆óGí””“&fñ∆&∆Uˆ∆ˆ6¬"b`¢Ä¢6W76ñˆ‰'VÊF∆SÚÁ6W76ñˆ‚Ê76ó7FÁE7ñÊ6VE˜6óFñˆ„ÚÊ∂ñÊB””–¢6W76ñˆ‰'VÊF∆SÚÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚Ê∂ñÊBb`¢á6W76ñˆ‰'VÊF∆SÚÁ6W76ñˆ‚Ê76ó7FÁE7ñÊ6VE˜6óFñˆ„ÚÊñÊFWÇÛÚí„–¢á6W76ñˆ‰'VÊF∆SÚÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚ÊñÊFWÇÛÚê¢í¿¢FV∆î◊3¢ÛÉ¿¢ˆÂ7F&∆U˜6óFñˆ„¢6VÊD∆ófU&VFñÊp¢“ì∞†¢gVÊ7Fñˆ‚∆∆˜tWFˆ÷Fñ57ñÊ2Ü÷ˆFS¢'&ÊvU˜7ñÊ2"¬'&V6VÁEˆˆÊ«í"¬&∆ófU˜&VFñÊr"í∞¢6ˆÁ7BW&÷ó76ñˆ‚“6ÜV6µ6˜W&6U7ñÊ5W&÷ó76ñˆ‚á≤÷ˆFR¬6˜W&6Tfñ∆&ñ∆óGí“ì∞¢ñbáW&÷ó76ñˆ‚Ê∆∆˜vVBí&WGW&‚G'VS∞¢6WEFˆ7Bá6˜W&6U7ñÊ4&∆ˆ6∂VD÷W76vRá6˜W&6Tfñ∆&ñ∆óGííì∞¢&WGW&‚f«6S∞¢–†¢gVÊ7Fñˆ‚VÊE6W76ñˆÂ&V6˜&BÄ¢6W76ñˆ‰ñC¢7G&ñÊr¿¢F6É¢'Fñ√≈ñ6≥≈6W76ñˆ‰'VÊF∆R¬'V˜FW2"¬'&V7FñˆÁ2"¬&&ˆˆ∂÷&∑2#„‡¢í∞¢6ˆÁ7B«ïF6Ç“≈BWáFVÊG26W76ñˆ‰'VÊF∆R¬&ˆˆ∑6ÜV∆dóFV”‚Ü'VÊF∆S¢Bì¢B”‚á∞¢‚‚Ê'VÊF∆R¿¢‚‚‚áF6ÇÁV˜FW2Ú≤V˜FW3¢≤‚‚Ê'VÊF∆RÁV˜FW2¬‚‚ÁF6ÇÁV˜FW5““¢∑“í¿¢‚‚‚áF6ÇÁ&V7FñˆÁ2Ú≤&V7FñˆÁ3¢≤‚‚Ê'VÊF∆RÁ&V7FñˆÁ2¬‚‚ÁF6ÇÁ&V7FñˆÁ5““¢∑“í¿¢‚‚‚áF6ÇÊ&ˆˆ∂÷&∑2Ú≤&ˆˆ∂÷&∑3¢≤‚‚Ê'VÊF∆RÊ&ˆˆ∂÷&∑2¬‚‚ÁF6ÇÊ&ˆˆ∂÷&∑5““¢∑“ê¢“ì∞¢6WE6W76ñˆ‰'VÊF∆RÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ«ïF6ÇÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢6WE&V6VÁBÇÜóFV◊2í”‡¢óFV◊2Ê÷ÇÜóFV“í”‚ÜóFV“Á6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ«ïF6ÇÜóFV“í¢óFV“íê¢ì∞¢6WD÷ÊvVD&ˆˆ≤ÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ«ïF6ÇÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢6WE6V∆V7FVD&ˆˆ≤ÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ«ïF6ÇÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢–†¢gVÊ7Fñˆ‚&W∆6U6W76ñˆÂV˜FRá6W76ñˆ‰ñC¢7G&ñÊr¬V˜FS¢V˜FRí∞¢6ˆÁ7B&W∆6R“≈BWáFVÊG26W76ñˆ‰'VÊF∆R¬&ˆˆ∑6ÜV∆dóFV”‚Ü'VÊF∆S¢Bì¢B”‚á∞¢‚‚Ê'VÊF∆R¿¢V˜FW3¢'VÊF∆RÁV˜FW2Ê÷ÇÜóFV“í”‚ÜóFV“ÊñB””“V˜FRÊñBÚV˜FR¢óFV“íê¢“ì∞¢6WE6W76ñˆ‰'VÊF∆RÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ&W∆6RÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢6WE&V6VÁBÇÜóFV◊2í”‡¢óFV◊2Ê÷ÇÜóFV“í”‚ÜóFV“Á6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ&W∆6RÜóFV“í¢óFV“íê¢ì∞¢6WD÷ÊvVD&ˆˆ≤ÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ&W∆6RÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢6WE6V∆V7FVD&ˆˆ≤ÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ&W∆6RÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢–†¢gVÊ7Fñˆ‚&V÷˜fU6W76ñˆÂV˜FRá6W76ñˆ‰ñC¢7G&ñÊr¬V˜FTñC¢7G&ñÊrí∞¢6ˆÁ7B&V÷˜fR“≈BWáFVÊG26W76ñˆ‰'VÊF∆R¬&ˆˆ∑6ÜV∆dóFV”‚Ü'VÊF∆S¢Bì¢B”‚á∞¢‚‚Ê'VÊF∆R¿¢V˜FW3¢'VÊF∆RÁV˜FW2Êfñ«FW"ÇÜóFV“í”‚óFV“ÊñB”“V˜FTñBê¢“ì∞¢6WE6W76ñˆ‰'VÊF∆RÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ&V÷˜fRÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢6WE&V6VÁBÇÜóFV◊2í”‡¢óFV◊2Ê÷ÇÜóFV“í”‚ÜóFV“Á6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ&V÷˜fRÜóFV“í¢óFV“íê¢ì∞¢6WD÷ÊvVD&ˆˆ≤ÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ&V÷˜fRÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢6WE6V∆V7FVD&ˆˆ≤ÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“6W76ñˆ‰ñBÚ&V÷˜fRÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢–†¢7ñÊ2gVÊ7Fñˆ‚FV∆WFUV˜FU&V6˜&Bá6W76ñˆ‰ñC¢7G&ñÊr¬V˜FTñC¢7G&ñÊrí∞¢6ˆÁ7B&W7V«B“vóB6∆≈Fˆˆ¬Ç&FV∆WFU˜V˜FR"¬≤6W76ñˆ‰ñB¬V˜FTñB“ì∞¢ñbÇ'VÊfñ∆&∆R"ñ‚&W7V«B«¬&W7V«BÁ7G'V7GW&VD6ˆÁFVÁCÚÊFV∆WFVBí∞¢6WEFˆ7BÇ.ã˘ûi⁄äÎ[Ÿ^k*i»ûXäôöNhâX©˛˚»Œä˚~Xhﬁä˘^Kàj 8""ì∞¢&WGW&‚f«6S∞¢–¢&V÷˜fU6W76ñˆÂV˜FRá6W76ñˆ‰ñB¬V˜FTñBì∞¢6WEFˆ7BÇ.ã˘ûi⁄KönXh^äÎ[Ÿ^[{.{∏˛XäôöN8""ì∞¢&WGW&‚G'VS∞¢–†¢7ñÊ2gVÊ7Fñˆ‚FV∆WFT&6ÜófTVÁG'íÄ¢óFV”¢&ˆˆ∑6ÜV∆dóFV“¿¢F&vWC¢&6ÜófTFV∆WFUF&vW@¢ì¢&ˆ÷ó6S∆&ˆˆ∆V„‚∞¢ñbáF&vWBÁ6˜W&6R””“'V˜FR"í∞¢&WGW&‚FV∆WFUV˜FU&V6˜&BÜóFV“Á6W76ñˆ‚ÊñB¬F&vWBÁ&V6˜&DñBì∞¢–¢6ˆÁ7B&W7V«B“vóB6∆≈Fˆˆ¬Ç&FV∆WFUˆ&ˆˆµˆ&6ÜófUˆVÁG'í"¬∞¢6W76ñˆ‰ñC¢óFV“Á6W76ñˆ‚ÊñB¿¢6˜W&6S¢F&vWBÁ6˜W&6R¿¢&V6˜&DñC¢F&vWBÁ&V6˜&Dñ@¢“ì∞¢ñbÇ'VÊfñ∆&∆R"ñ‚&W7V«B«¬&W7V«BÁ7G'V7GW&VD6ˆÁFVÁCÚÊFV∆WFVBí∞¢6WEFˆ7BÇ.ã˘ûi⁄äÎ[Ÿ^k*i»ûXäôöNhâX©˛˚»Œä˚~Xhﬁä˘^Kàj 8""ì∞¢&WGW&‚f«6S∞¢–¢ñbáF&vWBÁ6˜W&6R””“'&V7Fñˆ‚"«¬F&vWBÁ6˜W&6R””“&&ˆˆ∂÷&≤"í∞¢6ˆÁ7B&V÷˜fR“≈BWáFVÊG26W76ñˆ‰'VÊF∆R¬&ˆˆ∑6ÜV∆dóFV”‚Ü'VÊF∆S¢Bì¢B”‚á∞¢‚‚Ê'VÊF∆R¿¢‚‚‚áF&vWBÁ6˜W&6R””“'&V7Fñˆ‚ ¢Ú≤&V7FñˆÁ3¢'VÊF∆RÁ&V7FñˆÁ2Êfñ«FW"ÇÜVÁG'íí”‚VÁG'íÊñB”“F&vWBÁ&V6˜&DñBí–¢¢≤&ˆˆ∂÷&∑3¢'VÊF∆RÊ&ˆˆ∂÷&∑2Êfñ«FW"ÇÜVÁG'íí”‚VÁG'íÊñB”“F&vWBÁ&V6˜&DñBí“ê¢“ì∞¢6WE&V6VÁBÇÜóFV◊2í”‡¢óFV◊2Ê÷ÇÜVÁG'íí”‚VÁG'íÁ6W76ñˆ‚ÊñB””“óFV“Á6W76ñˆ‚ÊñBÚ&V÷˜fRÜVÁG'íí¢VÁG'íê¢ì∞¢6WE6W76ñˆ‰'VÊF∆RÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“óFV“Á6W76ñˆ‚ÊñBÚ&V÷˜fRÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢6WE6V∆V7FVD&ˆˆ≤ÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“óFV“Á6W76ñˆ‚ÊñBÚ&V÷˜fRÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢6WD÷ÊvVD&ˆˆ≤ÇÜ7W'&VÁBí”‡¢7W'&VÁCÚÁ6W76ñˆ‚ÊñB””“óFV“Á6W76ñˆ‚ÊñBÚ&V÷˜fRÜ7W'&VÁBí¢7W'&VÁ@¢ì∞¢“V«6R∞¢6ˆÁ7B6W76ñˆ‚“&W7V«BÁ7G'V7GW&VD6ˆÁFVÁCÚÁ6W76ñˆ‚2&VFñÊu6W76ñˆ‚¬VÊFVfñÊVC∞¢ñbá6W76ñˆ‚íWFFT&ˆˆ∑6ÜV∆e6W76ñˆ‚á6W76ñˆ‚ì∞¢–¢6WEFˆ7BÇ.ã˘ûi⁄KönXh^äÎ[Ÿ^[{.{∏˛XäôöN8""ì∞¢&WGW&‚G'VS∞¢–†¢7ñÊ2gVÊ7Fñˆ‚6fUV˜FUFÜ˜VváBÜ6ˆÁFVÁC¢7G&ñÊr¬Ê˜FS¢7G&ñÊrí∞¢ñbÇ6W76ñˆ‰'VÊF∆R«¬6ˆÁFVÁBÁG&ñ“Çí«¬Ê˜FRÁG&ñ“Çíí&WGW&„∞¢6ˆÁ7B7W'&VÁE˜6óFñˆ‚“6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ„∞¢6ˆÁ7BÊ˜&÷∆ó¶VD6ˆÁFVÁB“6ˆÁFVÁBÁ&W∆6RÇı«2≤ˆr¬""íÁG&ñ“Çì∞¢6ˆÁ7BWÜó7FñÊr“6W76ñˆ‰'VÊF∆RÁV˜FW2ÊfñÊBÄ¢áV˜FRí”‡¢V˜FRÁ˜6óFñˆ‚Ê∂ñÊB””“7W'&VÁE˜6óFñˆ‚Ê∂ñÊBb`¢V˜FRÁ˜6óFñˆ‚ÊñÊFWÇ””“7W'&VÁE˜6óFñˆ‚ÊñÊFWÇb`¢V˜FRÊ6ˆÁFVÁBÁ&W∆6RÇı«2≤ˆr¬""íÁG&ñ“Çí””“Ê˜&÷∆ó¶VD6ˆÁFVÁ@¢ì∞¢6ˆÁ7B&W7V«B“WÜó7FñÊp¢ÚvóB6∆≈Fˆˆ¬Ç'WFFU˜V˜FUˆÊ˜FR"¬∞¢6W76ñˆ‰ñC¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¿¢V˜FTñC¢WÜó7FñÊrÊñB¿¢Ê˜FS¢Ê˜FRÁG&ñ“Çê¢“ê¢¢vóB6∆≈Fˆˆ¬Ç'6fU˜V˜FR"¬∞¢6W76ñˆ‰ñC¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¿¢6ˆÁFVÁC¢Ê˜&÷∆ó¶VD6ˆÁFVÁB¿¢Ê˜FS¢Ê˜FRÁG&ñ“Çí¿¢˜6óFñˆ„¢7W'&VÁE˜6óFñˆ‚¿¢˜W&Fñˆ‰ñC¢7&VFT6∆ñVÁDñBÇê¢“ì∞¢ñbÇ'VÊfñ∆&∆R"ñ‚&W7V«Bí∞¢6WEFˆ7BÑ‰ıÙÑı5EÙ‘U54tRì∞¢&WGW&„∞¢–¢6ˆÁ7BV˜FR“&W7V«BÁ7G'V7GW&VD6ˆÁFVÁCÚÁV˜FR2V˜FR¬VÊFVfñÊVC∞¢ñbÇV˜FRí∞¢6WEFˆ7BÇ.h;>k9^k*i»ûK˘ﬁZŸéhâX©˛˚»Œä˚~Xhﬁä˘^Kàj 8""ì∞¢&WGW&„∞¢–¢ñbÜWÜó7FñÊrí&W∆6U6W76ñˆÂV˜FRá6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¬V˜FRì∞¢V«6RVÊE6W76ñˆÂ&V6˜&Bá6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¬≤V˜FW3¢∑V˜FU““ì∞¢6WEFˆ7BÜWÜó7FñÊrÚ.ã˘ûi⁄h;>k9^[{.{∏˛K˙ÓiKû8""¢.h;>k9^[{.{∏˛yYûY éã˘ûX˙^ixãÎû8""ì∞¢–†¢7ñÊ2gVÊ7Fñˆ‚6fUV˜FT6∆V%FÜ˜VváBáV˜FTñC¢7G&ñÊr¬6∆V%FÜ˜VváC¢7G&ñÊrí∞¢ñbÇ6W76ñˆ‰'VÊF∆Rí&WGW&‚VÊFVfñÊVC∞¢6ˆÁ7B&W7V«B“vóB6∆≈Fˆˆ¬Ç'WFFU˜V˜FUˆÊ˜FR"¬∞¢6W76ñˆ‰ñC¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¿¢V˜FTñB¿¢6∆V%FÜ˜Vvá@¢“ì∞¢ñbÇ'VÊfñ∆&∆R"ñ‚&W7V«Bí∞¢6WEFˆ7BÑ‰ıÙÑı5EÙ‘U54tRì∞¢&WGW&‚VÊFVfñÊVC∞¢–¢6ˆÁ7BV˜FR“&W7V«BÁ7G'V7GW&VD6ˆÁFVÁCÚÁV˜FR2V˜FR¬VÊFVfñÊVC∞¢ñbÇV˜FRí∞¢6WEFˆ7BÇ.kà^h	ﬁk*i»ûK˘ﬁZŸéhâX©˛˚»Œä˚~Xhﬁä˘^Kàj 8""ì∞¢&WGW&‚VÊFVfñÊVC∞¢–¢&W∆6U6W76ñˆÂV˜FRá6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¬V˜FRì∞¢6WEFˆ7BáV˜FRÊ6∆V%FÜ˜VváBÚ.kà^h	ﬁ[{.{∏˛iKnZ[ﬁ8""¢.kà^h	ﬁ[{.kà^zõÆ8""ì∞¢&WGW&‚V˜FS∞¢–†¢7ñÊ2gVÊ7Fñˆ‚fñÊó6ÖFˆFíÇí∞¢ñbÇ6W76ñˆ‰'VÊF∆Rí&WGW&„∞¢6ˆÁ7B7W'&VÁE˜6óFñˆ‚“6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ„∞¢fˆñBfñÊ∆ó¶T7FófU&VFñÊu&V6˜&BÇì∞¢6ˆÁ7B&W7V«B“vóB6∆≈Fˆˆ¬Ç&fñÊó6Ö˜FˆFï˜&VFñÊr"¬∞¢6W76ñˆ‰ñC¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¿¢˜6óFñˆ„¢7W'&VÁE˜6óFñˆ‚¿¢7&VFT&ˆˆ∂÷&≥¢G'VR¿¢˜W&Fñˆ‰ñC¢7&VFT6∆ñVÁDñBÇê¢“ì∞¢6ˆÁ7B6fVE6W76ñˆ‚“&W7V«BÁ7G'V7GW&VD6ˆÁFVÁCÚÁ6W76ñˆ‚2&VFñÊu6W76ñˆ‚¬VÊFVfñÊVC∞¢6ˆÁ7B&ˆˆ∂÷&≤“&W7V«BÁ7G'V7GW&VD6ˆÁFVÁCÚÊ&ˆˆ∂÷&≤26W76ñˆ‰'VÊF∆U≤&&ˆˆ∂÷&∑2%’∂ÁV÷&W%“¬VÊFVfñÊVC∞¢ñbá6fVE6W76ñˆ‚íWFFT&ˆˆ∑6ÜV∆e6W76ñˆ‚á6fVE6W76ñˆ‚ì∞¢ñbÜ&ˆˆ∂÷&≤bb6W76ñˆ‰'VÊF∆RÊ&ˆˆ∂÷&∑2Á6ˆ÷RÇÜóFV“í”‚óFV“ÊñB””“&ˆˆ∂÷&≤ÊñBíí∞¢VÊE6W76ñˆÂ&V6˜&Bá6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¬≤&ˆˆ∂÷&∑3¢∂&ˆˆ∂÷&µ““ì∞¢–¢6fU&VFW%vñFvWE7FFRá∞¢67&VV„¢&Üˆ÷R"¿¢6W76ñˆ‰ñC¢6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¿¢˜6óFñˆ‰ñÊFWÉ¢7W'&VÁE˜6óFñˆ‚ÊñÊFWÇ¿¢67&ˆ∆≈F˜¢¿¢ñ÷÷W'6ófS¢f«6R¿¢6ˆ∆∆6VC¢f«6P¢“ì∞¢6WE&VFW$ñ÷÷W'6ófRÜf«6Rì∞¢6WE&VFW$6ˆ∆∆6VBÜf«6Rì∞¢6WE&VFW%67&ˆ∆≈F˜Éì∞¢6WEFˆ7BÜ[{.{∏˛äÎKÿ˛z ¬G∂7W'&VÁE˜6óFñˆ‚ÊñÊFWá“ö^˚»ŒKàæj K…ÆK∏Óã˘ûòxŒ{∫~{∫ﬁ8&ì∞¢ÊfñvFñˆÂ&WVW7E&VbÊ7W'&VÁB≥“∞¢6WE67&VV‚Ç&Üˆ÷R"ì∞¢–†¢6ˆÁ7B&VFW%&˜2“W6T÷V÷ÚÇÇí”‚á∞¢ˆ‰&6≥¢Çí”‚∞¢fˆñBfñÊ∆ó¶T7FófU&VFñÊu&V6˜&BÇì∞¢ÊfñvFñˆÂ&WVW7E&VbÊ7W'&VÁB≥“∞¢6WE&VFW$ñ÷÷W'6ófRÜf«6Rì∞¢6WE&VFW$6ˆ∆∆6VBÜf«6Rì∞¢6WE67&VV‚á&VFW%&WGW&Â67&VV‚ì∞¢–¢“í¬∑&VFW%&WGW&Â67&VVÂ“ì∞†¢W6TVffV7BÇÇí”‚∞¢ñbÄ¢&W7F˜&TGFV◊FVBÊ7W'&VÁB«¿¢&W7F˜&VEvñFvWE7FFSÚÁ6W76ñˆ‰ñB«¿¢&W7F˜&VEvñFvWE7FFRÁ67&VV‚”“&Ê˜fV¬ ¢í&WGW&„∞¢6ˆÁ7BóFV““&V6VÁBÊfñÊBÇÜ6ÊFñFFRí”‚6ÊFñFFRÁ6W76ñˆ‚ÊñB””“&W7F˜&VEvñFvWE7FFRÁ6W76ñˆ‰ñBì∞¢ñbÇóFV“í&WGW&„∞¢&W7F˜&TGFV◊FVBÊ7W'&VÁB“G'VS∞¢6WE&VFW%67&ˆ∆≈F˜á&W7F˜&VEvñFvWE7FFRÁ67&ˆ∆≈F˜ÛÚì∞¢fˆñB6ˆÁFñÁVU&VFñÊrÜóFV“ì∞¢“¬∑&V6VÁB¬&W7F˜&VEvñFvWE7FFU“ì∞†¢W6TVffV7BÇÇí”‚∞¢ñbá67&VV‚”“&Ê˜fV¬"«¬6W76ñˆ‰'VÊF∆R«¬&W7F˜&VEvñFvWE7FFSÚÁ6W76ñˆ‰ñBí&WGW&„∞¢6ˆÁ7B6‰FV6ñFU&W7F˜&Tfñ∆VB–¢&ˆˆ∑6ÜV∆e7FFR””“&fñ∆VB"«¿¢Ü&ˆˆ∑6ÜV∆e7FFR””“'&VGí"b`¢&V6VÁBÊ∆VÊwFÇ‚b`¢&V6VÁBÁ6ˆ÷RÇÜ6ÊFñFFRí”‚6ÊFñFFRÁ6W76ñˆ‚ÊñB””“&W7F˜&VEvñFvWE7FFRÁ6W76ñˆ‰ñBíì∞¢ñbÇ6‰FV6ñFU&W7F˜&Tfñ∆VBí&WGW&„∞¢&W7F˜&TGFV◊FVBÊ7W'&VÁB“G'VS∞¢6WE&VFW$ñ÷÷W'6ófRÜf«6Rì∞¢6WE&VFW$6ˆ∆∆6VBÜf«6Rì∞¢6WE67&VV‚Ç&Üˆ÷R"ì∞¢“¬∂&ˆˆ∑6ÜV∆e7FFR¬&V6VÁB¬&W7F˜&VEvñFvWE7FFSÚÁ6W76ñˆ‰ñB¬67&VV‚¬6W76ñˆ‰'VÊF∆U“ì∞†¢6ˆÁ7BW6ñÊt∆&vTÊ˜fV≈&WfñWr–¢6˜W&6UFWáBÊ∆VÊwFÇ‚ƒ$tUÙ‰ıdT≈ıDUÖD$Tı$UdîUuÙ4Ñ%2b`¢Üñ◊˜'E&ˆw&W72Êfñ∆U6ó¶RÛÚí‚ƒ$tUÙ‰ıdT≈ıDUÖD$Tı$UdîUuÙ%ïDU3∞¢6ˆÁ7B6˜W&6UFWáDñÁWEf«VR“W6ñÊt∆&vTÊ˜fV≈&WfñWp¢ÚG∑6˜W&6UFWáBÁ6∆ñ6RÉ¬ƒ$tUÙ‰ıdT≈ıDUÖD$Tı$UdîUuÙ4Ñ%2ó’∆Â∆Ó˚»éZJ~ih~Kªn[{.ä˚æX˘n˚»ŒãÈ>XZ^jnX˙ÆiãÓzKÆö(Näxé˚…æã˘æXZ^ôà^ä˚æi{nK…ÆK€˛yJéZËŒi[Nj⁄>ih~8.˚»ñ ¢¢6˜W&6UFWáC∞†¢6ˆÁ7B6Ü˜tÜˆ÷R“67&VV‚””“&Üˆ÷R"«¬á67&VV‚””“&Ê˜fV¬"bb6W76ñˆ‰'VÊF∆Rì∞†¢&WGW&‚Ä¢∆Fób6∆74Ê÷S◊∂◊67&VV‚“G∑67&VVÁ“∆ñ'&'í◊FÜV÷R“G∂∆ñ'&'ï6∂ñÁ÷”‡¢∑6Ü˜tÜˆ÷RÚÄ¢ƒÜˆ÷P¢&ˆˆ∑6ÜV∆c◊∑&V6VÁG–¢&VFñÊu&V6˜&G3◊∑&VFñÊu&V6˜&G7–¢∆ˆFñÊs◊∂&ˆˆ∑6ÜV∆e7FFR””“&∆ˆFñÊr'–¢∆ˆDW'&˜#◊∂&ˆˆ∑6ÜV∆e7FFR””“&fñ∆VB'–¢6∂ñ„◊∂∆ñ'&'ï6∂ñÁ–¢ˆÂ6∂ñ‰6ÜÊvS◊∂6ÜÊvT∆ñ'&'ï6∂ñÁ–¢ˆÂ&Vg&W6É◊≤Çí”‚fˆñB&Vg&W6ÑÊ˜fVƒ&ˆˆ∑6ÜV∆bÇó–¢ˆ‰ÊWs◊∂&VvñÁ–¢ˆ‰˜V„◊≤ÜóFV“í”‚∞¢6WE&VFW$6ˆ∆∆6VBÜf«6Rì∞¢˜V‰&ˆˆ¥6˜fW"ÜóFV“ì∞¢◊–¢ˆÂ&Vñ◊˜'C◊∑&W&U&Vñ◊˜'G–¢ˆ‰÷ÊvS◊≤ÜóFV“í”‚fˆñB˜V‰&ˆˆ¥÷ÊvV÷VÁBÜóFV“ó–¢ˆ‰WáÊC◊≤Çí”‚fˆñB&WVW7E&VFW$gV∆«67&VV‚Çó–¢Û‡¢í¢ÁV∆«–¢∑67&VV‚””“&6˜fW""bb6V∆V7FVD&ˆˆ≤ÚÄ¢ƒ&ˆˆ¥6˜fW ¢óFV”◊∑6V∆V7FVD&ˆˆ∑–¢ˆ‰&6≥◊≤Çí”‚∞¢ÊfñvFñˆÂ&WVW7E&VbÊ7W'&VÁB≥“∞¢6WE67&VV‚Ç&Üˆ÷R"ì∞¢◊–¢ˆÂ&VC◊≤ÜóFV“í”‚∞¢6WE&VFW$6ˆ∆∆6VBÜf«6Rì∞¢6WE&VFW%&WGW&Â67&VV‚Ç&6˜fW""ì∞¢fˆñB6ˆÁFñÁVU&VFñÊrÜóFV“ì∞¢◊–¢ˆÂ&Vñ◊˜'C◊∑&W&U&Vñ◊˜'G–¢ˆ‰÷ÊvS◊≤ÜóFV“í”‚fˆñB˜V‰&ˆˆ¥÷ÊvV÷VÁBÜóFV“ó–¢ˆ‰ßV◊◊≤ÜóFV“¬F&vWE˜6óFñˆ‚í”‚∞¢6WE&VFW$6ˆ∆∆6VBÜf«6Rì∞¢6WE&VFW%&WGW&Â67&VV‚Ç&6˜fW""ì∞¢fˆñB6ˆÁFñÁVU&VFñÊrÜóFV“¬F&vWE˜6óFñˆ‚ì∞¢◊–¢ˆ‰FV∆WFTVÁG'ì◊∂FV∆WFT&6ÜófTVÁG'ó–¢Û‡¢í¢ÁV∆«–¢∑67&VV‚””“'6WGW"ÚÄ¢∆÷ñ‚6∆74Ê÷S“'6WGW◊6ÜV∆¬#‡¢∆'WGFˆ‡¢GóS“&'WGFˆ‚ ¢6∆74Ê÷S“&&6≤÷∆ñÊ≤ ¢ˆ‰6∆ñ6≥◊≤Çí”‚∞¢ÊfñvFñˆÂ&WVW7E&VbÊ7W'&VÁB≥“∞¢6WE67&VV‚Ç&Üˆ÷R"ì∞¢◊–¢‡¢ƒ'&˜t∆VgB6∆74Ê÷S“&∆ñ'&'í÷7Fñˆ‚÷ñ6ˆ‚"&ñ÷ÜñFFV„“'G'VR"7G&ˆ∂UvñGFÉ◊≥„á“Û‡¢«7„Óã˘NYπÓ[˛z©”¬˜7„‡¢¬ˆ'WGFˆ„‡¢∆ÉÓ[˛ä˚NX[ä˚≥¬ˆÉ‡¢«Á∂WÜó7FñÊu6W76ñˆ‚Ú{∫~{∫ﬁ8¢G∂WÜó7FñÊu6W76ñˆ‚ÁFóF∆Wﬁ8∂¢.XxnZH~Z[ﬁXh^ZÎû˚»ŒhâK∫Œ[Kàã[~[»Zxæ8"'”¬˜‡¢∆∆&V√ÓKŸŒY8Y”∆ñÁWB&ñ÷∆&V√“.KŸŒY8Y“"f«VS◊∑FóF∆W“ˆ‰6ÜÊvS◊≤ÜRí”‚6WEFóF∆RÜRÁF&vWBÁf«VRó“Û„¬ˆ∆&V√‡¢∆Fób6∆74Ê÷S“&Ê˜fV¬◊6˜W&6R÷fñV∆B#‡¢∆∆&V¬áF÷ƒf˜#“&Ê˜fV¬◊6˜W&6R◊FWáB#Ó[˛ä˚Nj⁄>ihs¬ˆ∆&V√‡¢«FWáF&V¢ñC“&Ê˜fV¬◊6˜W&6R◊FWáB ¢6∆74Ê÷S“'6˜W&6R÷ñÁWB ¢f«VS◊∑6˜W&6UFWáDñÁWEf«VW–¢&VDˆÊ«ì◊∑W6ñÊt∆&vTÊ˜fV≈&WfñWw–¢ˆ‰6ÜÊvS◊≤ÜRí”‚∞¢6WE6˜W&6UFWáBÜRÁF&vWBÁf«VRì∞¢6WDñ◊˜'E&ˆw&W72á≤7FvS¢&ñF∆R"“ì∞¢◊–¢∆6VÜˆ∆FW#“.{)éãKBEÖBhâb÷&∂F˜v‚ih~i ¬ ¢Û‡¢∑W6ñÊt∆&vTÊ˜fV≈&WfñWrÚÄ¢«6∆74Ê÷S“'6˜W&6R◊&WfñWr÷Ê˜FR#‡¢ZJ~ih~Kªn[{.ä˚æX˘n˚»Œj⁄>ih~KàﬁY éãÈ>XZ^jnòxŒZËŒi[N[^[»˚»Œò˛XX“ïBX⁄Kÿ˛˚…æã˘æXZ^ôà^ä˚æYÓK…ÆK€˛yJéZËŒi[NXh^ZÎû8 ¢¬˜‡¢í¢ÁV∆«–¢∆Fób6∆74Ê÷S“'6˜W&6R÷ñ◊˜'B◊&˜r#‡¢∆∆&V¬6∆74Ê÷S“'6˜W&6R÷ñ◊˜'B÷'WGFˆ‚#‡¢KàÆK UT"ÚEÖBÚ÷&∂F˜v‡¢∆ñÁW@¢&ñ÷∆&V√“.KàÆK EÖBÚ÷&∂F˜v‚ ¢GóS“&fñ∆R ¢66WC“"ÊWV"¬ÁGáB¬Ê÷B¬Ê÷&∂F˜v‚∆∆ñ6Fñˆ‚ˆWV"∑¶ó«FWáB˜∆ñ‚«FWáBˆ÷&∂F˜v‚ ¢ˆ‰6ÜÊvS◊≤ÜWfVÁBí”‚∞¢fˆñBñ◊˜'DÊ˜fVƒfñ∆RÜWfVÁBÁF&vWBÊfñ∆W3ÚÂ≥“ì∞¢WfVÁBÁF&vWBÁf«VR“"#∞¢◊–¢Û‡¢¬ˆ∆&V√‡¢«7„ÓiJ˛h»UT.8EÖBY(¬÷&∂F˜vÓ˚…¥UT"K…ÆàzÆX™éh˘X˘nz∫à®.j⁄>ih~8#¬˜7„‡¢¬ˆFóc‡¢ƒñ◊˜'E&ˆw&W75ÊV¬&ˆw&W73◊∂ñ◊˜'E&ˆw&W77“Û‡¢¬ˆFóc‡¢∆∆&V¬6∆74Ê÷S“'&V÷V÷&W"◊&˜r#„∆ñÁWBGóS“&6ÜV6∂&˜Ç"6ÜV6∂VC◊∑&V÷V÷&W&VG“ˆ‰6ÜÊvS◊≤ÜRí”‚6WE&V÷V÷&W&VBÜRÁF&vWBÊ6ÜV6∂VBó“ÛÓY éi ŒäÎÓZH~äÎKÿ˛ã˘ûi ŒKöc¬ˆ∆&V√‡¢«6∆74Ê÷S“'&óf7í÷Ê˜FR#‡¢j⁄>ih~K…ÆK˘ﬁZŸéXãK⁄y®NzxK´ÆK©z∫˛˚»ŒKÈæhòæiÀÆY(ŒyK^àI{∫ﬁä˚æ˚…æKàﬁK…ÆàzÆX™éX˘{πí6ÜDuN8.X˙Æi»ûx+û(	ŒôzÂ&˜vÓ(	ﬁhân(	ŒY(≈&˜vÓKàã[~y»æã˘ûö^(	ﬁi{n˚»ŒòûKäﬁX˙^ZŸhân[Ÿ>Xòﬁö^hòﬁK…ÆX˘ò8 ¢¬˜‡¢∆'WGFˆ‡¢6∆74Ê÷S“&7Fñˆ‚◊&ñ÷'ívñFR÷'WGFˆ‚ ¢Fó6&∆VC◊∑7F'E&VFñÊtñ‰f∆ñváG–¢ˆ‰6∆ñ6≥◊≤Çí”‚fˆñB7V&÷óE&VFñÊu6WGWÇó–¢‡¢∑7F'E&VFñÊtñ‰f∆ñváBÚÄ¢ƒ∆ˆFW$6ó&6∆P¢6∆74Ê÷S“&∆ñ'&'í÷7Fñˆ‚÷ñ6ˆ‚&VFW"÷7Fñˆ‚◊7ñÊÊW" ¢&ñ÷ÜñFFV„“'G'VR ¢7G&ˆ∂UvñGFÉ◊≥„á–¢Û‡¢í¢Ä¢ƒ&ˆˆ¥˜V‚6∆74Ê÷S“&∆ñ'&'í÷7Fñˆ‚÷ñ6ˆ‚"&ñ÷ÜñFFV„“'G'VR"7G&ˆ∂UvñGFÉ◊≥„á“Û‡¢ó–¢«7„Á∑7F'E&VFñÊtñ‰f∆ñváBÚ.j⁄>Y éã˘æXZ^(
b"¢.ã˘æXZ^ôà^ä˚æ[˛z©“'”¬˜7„‡¢¬ˆ'WGFˆ„‡¢¬ˆ÷ñ„‡¢í¢ÁV∆«–¢∑67&VV‚””“&Ê˜fV¬"bb6W76ñˆ‰'VÊF∆RÚÄ¢ƒÊ˜fV≈&VFW ¢6W76ñˆ„◊∑6W76ñˆ‰'VÊF∆RÁ6W76ñˆÁ–¢6áVÊ∑3◊∂6áVÊ∑7–¢6fVEV˜FW3◊∑6W76ñˆ‰'VÊF∆RÁV˜FW7–¢ˆÂ˜6óFñˆ„◊∂6ÜÊvU˜6óFñˆÁ–¢ˆÂ6Ü&UvS◊∑6Ü&TÊ˜fV≈vW–¢ˆ‰6µ6V∆V7Fñˆ„◊∂6¥&˜WDÊ˜fV≈6V∆V7FñˆÁ–¢ˆÂ6fUFÜ˜VváC◊∑6fUV˜FUFÜ˜VváG–¢ˆÂ6fT6∆V%FÜ˜VváC◊∑6fUV˜FT6∆V%FÜ˜VváG–¢ˆ‰FV∆WFUV˜FS◊≤áV˜FTñBí”‚FV∆WFUV˜FU&V6˜&Bá6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÊñB¬V˜FTñBó–¢ˆ‰fñÊó6É◊∂fñÊó6ÖFˆFó–¢ˆ‰gV∆«67&VV„◊≤Çí”‚fˆñB˜V‰gV∆«67&VVÂ&VFW"Çó–¢gV∆«67&VV‰∆&V√◊∂Ü˜7D∆ñ˜WBÊFó7∆î÷ˆFR””“&gV∆«67&VV‚"Ú.òX{ÆXZé[Ú"¢.XZé[˛ôà^ä˚≤'–¢ñ÷÷W'6ófS◊∑&VFW$ñ÷÷W'6ófW–¢∆ñ˜WE&Wfó6ñˆ„◊∂Ü˜7D∆ñ˜WBÁ&Wfó6ñˆÁ–¢7Fñˆ‰ñ‰f∆ñváC◊∑7ñÊ5&WVW7Dñ‰f∆ñváG–¢6Â&WVW7Eó◊∂Ü˜7D∆ñ˜WBÊ6Â&WVW7EóbbÜ˜7D∆ñ˜WBÊFó7∆î÷ˆFR”“'ó'–¢ˆÂ&WVW7Eó◊≤Çí”‚fˆñB&WVW7E&VFW%óÇó–¢6ˆ∆∆6VC◊∑&VFW$6ˆ∆∆6VG–¢ˆ‰WáÊC◊≤Çí”‚6WE&VFW$6ˆ∆∆6VBÜf«6Ró–¢6‰6ˆ∆∆6S◊∂Ü˜7D∆ñ˜WBÊ∆ñ˜WB””“&6ˆ◊7B"bbÜ˜7D∆ñ˜WBÊFó7∆î÷ˆFR””“&ñÊ∆ñÊR'–¢ˆ‰6ˆ∆∆6S◊≤Çí”‚6WE&VFW$6ˆ∆∆6VBáG'VRó–¢ñÊóFñ≈67&ˆ∆≈F˜◊∑&VFW%67&ˆ∆≈F˜–¢ˆÂ67&ˆ∆≈˜6óFñˆ„◊∑6WE&VFW%67&ˆ∆≈F˜–¢≤‚‚Á&VFW%&˜7–¢Û‡¢í¢ÁV∆«–¢∂˜fW&∆í””“&÷ÊvV÷VÁB"bb÷ÊvVD&ˆˆ≤ÚÄ¢ƒ&ˆˆ¥÷ÊvV÷VÁE6ÜVW@¢'VÊF∆S◊∂÷ÊvVD&ˆˆ∑–¢ˆÂ&VÊ÷S◊≤áFóF∆Rí”‚fˆñB&VÊ÷T÷ÊvVD&ˆˆ≤áFóF∆Ró–¢ˆÂ7FGW3◊≤á7FGW2í”‚fˆñB6WD÷ÊvVD&ˆˆµ7FGW2á7FGW2ó–¢ˆ‰FV∆WFS◊≤Ü˜FñˆÁ2í”‚fˆñBFV∆WFT÷ÊvVD&ˆˆ≤Ü˜FñˆÁ2ó–¢ˆ‰6∆˜6S◊≤Çí”‚∞¢6WD÷ÊvVD&ˆˆ≤ÜÁV∆¬ì∞¢6WD˜fW&∆íÜÁV∆¬ì∞¢◊–¢Û‡¢í¢ÁV∆«–¢∑7ñÊ46Üˆñ6T˜V‚bb6W76ñˆ‰'VÊF∆RÚÄ¢≈7ñÊ46Üˆñ6U6ÜVW@¢76ó7FÁD∆&V√◊∑6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚Ê76ó7FÁE7ñÊ6VE˜6óFñˆ„ÚÊ∆&V¬ÛÚ.[»ZKB'–¢W6W$∆&V√◊∑6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚Ê∆&V«–¢&V6VÁD∆&V√“.ä^i»ã˘RöR ¢ˆ‰gV∆√◊≤Çí”‚fˆñB7F'DgV∆ƒ6F6ÖWÇó–¢ˆ‰7W'&VÁC◊≤Çí”‚∞¢6WE7ñÊ46Üˆñ6T˜V‚Üf«6Rì∞¢fˆñB∆ˆˆ¥DÊ˜fV¬Ä¢6áVÊ∑5∑6W76ñˆ‰'VÊF∆RÁ6W76ñˆ‚ÁW6W$7W'&VÁE˜6óFñˆ‚ÊñÊFWÇ““ÛÚ""¿¢" ¢ì∞¢◊–¢ˆÂ&V6VÁC◊≤Çí”‚fˆñB6VÊE&V6VÁDÊ˜fVƒ6ˆÁFWáBÇó–¢ˆ‰6Ê6V√◊≤Çí”‚6WE7ñÊ46Üˆñ6T˜V‚Üf«6Ró–¢Û‡¢í¢ÁV∆«–¢∑7ñÊ4¶ˆ"ÚÄ¢≈7ñÊ5&ˆw&W756ÜVW@¢¶ˆ#◊∑7ñÊ4¶ˆ'–¢ˆ‰6ˆÊfó&”◊≤Çí”‚fˆñB6ˆÊfó&’7ñÊ4&F6ÇÇó–¢ˆÂ&WG'ì◊≤Çí”‚fˆñB6VÊE7ñÊ4&F6Çá7ñÊ4¶ˆ"ó–¢ˆ‰6Ê6V√◊≤Çí”‚fˆñB6Ê6Vƒ7W'&VÁE7ñÊ2Çó–¢Û‡¢í¢ÁV∆«–¢∑Fˆ7BÚ∆Fób6∆74Ê÷S“'Fˆ7B"&ˆ∆S“'7FGW2#Á∑Fˆ7G”¬ˆFóc‚¢ÁV∆«–¢¬ˆFóc‡¢ì∞ß–†¶gVÊ7Fñˆ‚7&VFT∆ˆ6≈6W76ñˆ‚áFóF∆S¢7G&ñÊrì¢&VFñÊu6W76ñˆ‚∞¢6ˆÁ7BÊ˜r“ÊWrFFRÇíÁFÙï4ı7G&ñÊrÇì∞¢&WGW&‚∞¢ñC¢7&VFT6∆ñVÁDñBÇí¿¢FóF∆R¿¢GóS¢&Ê˜fV¬"¿¢7FGW3¢&7FófR"¿¢W6W$7W'&VÁE˜6óFñˆ„¢÷∂U˜6óFñˆ‚Éí¿¢76ó7FÁE7ñÊ6VE˜6óFñˆ„¢ÁV∆¬¿¢∆ófU&VFñÊtVÊ&∆VC¢f«6R¿¢6W76ñˆÂ&VfW&VÊ6W3¢7G'V7GW&VD6∆ˆÊRÑDTdT≈Eı4U54îÙÂı$TdU$T‰4U2í¿¢6˜W&6T÷ÊñfW7C¢ÁV∆¬¿¢7&VFVDC¢Ê˜r¿¢WFFVDC¢Ê˜r¿¢∆7E&VDC¢Ê˜p¢”∞ß–†¶gVÊ7Fñˆ‚f˜&÷D6∆˜VEW∆ˆDFñvÊ˜7Fñ72Ä¢FñvÊ˜7Fñ73¢6∆˜VEW∆ˆDFñvÊ˜7Fñ72¬VÊFVfñÊVB¿¢WáG&¢∞¢6WE6˜W&6T÷ÊñfW7D6∆∆VCÛ¢&ˆˆ∆V„∞¢6WE6˜W&6T÷ÊñfW7E7FGW3Û¢&Ê˜Eˆ6∆∆VB"¬'7V66W72"¬&fñ«W&R#∞¢6∆˜VE7FGW3Û¢7G&ñÊs∞¢““∑–¢í∞¢ñbÇFñvÊ˜7Fñ72í&WGW&‚.K©z∫˛j⁄>ih~ä˚~k.ZKãJR#∞¢&WGW&‚∞¢'&ñFvUFˆˆƒfñ∆&∆S“G∂FñvÊ˜7Fñ72Ê'&ñFvUFˆˆƒfñ∆&∆RÚ'ñW2"¢&ÊÚ'÷¿¢'&ñFvUW∆ˆE7F'FVC“G∂FñvÊ˜7Fñ72Ê'&ñFvUW∆ˆE7F'FVBÚ'ñW2"¢&ÊÚ'÷¿¢'&ñFvUW∆ˆE7FGW3“G∂FñvÊ˜7Fñ72Ê'&ñFvUW∆ˆE7FGW7÷¿¢FñvÊ˜7Fñ72Ê'&ñFvUW∆ˆDW'&˜"Ú'&ñFvUW∆ˆDW'&˜#“G∂FñvÊ˜7Fñ72Ê'&ñFvUW∆ˆDW'&˜'÷¢""¿¢&WGW&ÊVD6∆˜VE7ñÊ4VÊ&∆VC“G∂FñvÊ˜7Fñ72Á&WGW&ÊVD6∆˜VE7ñÊ4VÊ&∆VBÚ'ñW2"¢&ÊÚ'÷¿¢Fó&V7EW∆ˆE7F'FVC“G∂FñvÊ˜7Fñ72ÊFó&V7EW∆ˆE7F'FVBÚ'ñW2"¢&ÊÚ'÷¿¢Fó&V7EW∆ˆE7FGW3“G∂FñvÊ˜7Fñ72ÊFó&V7EW∆ˆE7FGW7÷¿¢FñvÊ˜7Fñ72ÊFó&V7EW∆ˆDW'&˜"ÚFó&V7EW∆ˆDW'&˜#“G∂FñvÊ˜7Fñ72ÊFó&V7EW∆ˆDW'&˜'÷¢""¿¢6WE6˜W&6T÷ÊñfW7D6∆∆VC“G∂WáG&Á6WE6˜W&6T÷ÊñfW7D6∆∆VBÚ'ñW2"¢&ÊÚ'÷¿¢6WE6˜W&6T÷ÊñfW7E7FGW3“G∂WáG&Á6WE6˜W&6T÷ÊñfW7E7FGW2ÛÚ&Ê˜Eˆ6∆∆VB'÷¿¢WáG&Ê6∆˜VE7FGW2Ú6∆˜VE7FGW3“G∂WáG&Ê6∆˜VE7FGW7÷¢" ¢“Êfñ«FW"Ñ&ˆˆ∆V‚íÊ¶ˆñ‚Ç.˚…≤"ì∞ß–†¶gVÊ7Fñˆ‚ñ◊˜'E&ˆw&W75ÊV¬á≤&ˆw&W72”¢≤&ˆw&W73¢ñ◊˜'E&ˆw&W72“í∞¢ñbá&ˆw&W72Á7FvR””“&ñF∆R"í&WGW&‚ÁV∆√∞¢&WGW&‚Ä¢«6V7Fñˆ‚6∆74Ê÷S“&ñ◊˜'B◊&ˆw&W72"&ñ÷∆&V√“.Z˚ŒXZ^ä¯Æij“#‡¢«7G&ˆÊsÓZ˚ŒXZ^ä¯Æij”¬˜7G&ˆÊs‡¢«ÓôãnjÎ^˚…ß∂ñ◊˜'E7FvT∆&V¬á&ˆw&W72Á7FvRó”¬˜‡¢∑&ˆw&W72Êfñ∆TÊ÷RÚ«Óih~Kªn˚…ß∑&ˆw&W72Êfñ∆TÊ÷W”¬˜‚¢ÁV∆«–¢∑GóVˆb&ˆw&W72Êfñ∆U6ó¶R””“&ÁV÷&W""Ú«‰fñ∆RÁ6ó¶^˚…ß∂f˜&÷D'óFW2á&ˆw&W72Êfñ∆U6ó¶Ró”¬˜‚¢ÁV∆«–¢∑GóVˆb&ˆw&W72ÊFV6ˆFVEFWáD∆VÊwFÇ””“&ÁV÷&W""Ú«ÊFV6ˆFVEFWáD∆VÊwFé˚…ß∑&ˆw&W72ÊFV6ˆFVEFWáD∆VÊwFá”¬˜‚¢ÁV∆«–¢«Á6˜W&6TVÊGˆñÁD&6^˚…ß∑&ˆw&W72Á6˜W&6TVÊGˆñÁD&6U&W6VÁBÚ'&W6VÁB"¢&÷ó76ñÊr'”¬˜‡¢∑&ˆw&W72ÁW∆ˆE7FGW2Ú«ÁW∆ˆN˚…ß∑&ˆw&W72ÁW∆ˆE7FGW7”¬˜‚¢ÁV∆«–¢∑&ˆw&W72Á6˜W&6TñBÚ«Á6˜W&6TñN˚…ß∑&ˆw&W72Á6˜W&6TñG”¬˜‚¢ÁV∆«–¢∑GóVˆb&ˆw&W72Á6ó¶T'óFW2””“&ÁV÷&W""Ú«Á6ó¶T'óFW>˚…ß∑&ˆw&W72Á6ó¶T'óFW7”¬˜‚¢ÁV∆«–¢∑GóVˆb&ˆw&W72Á&w&Ñ6˜VÁB””“&ÁV÷&W""Ú«Á&w&Ñ6˜VÁN˚…ß∑&ˆw&W72Á&w&Ñ6˜VÁG”¬˜‚¢ÁV∆«–¢∑&ˆw&W72Á6W76ñˆ‰ñBÚ«Á6W76ñˆ‰ñN˚…ß∑&ˆw&W72Á6W76ñˆ‰ñG”¬˜‚¢ÁV∆«–¢∑&ˆw&W72ÊñÊFWÜVDF%7FGW2Ú«‰ñÊFWÜVDD.˚…ß∑&ˆw&W72ÊñÊFWÜVDF%7FGW7”¬˜‚¢ÁV∆«–¢∑&ˆw&W72Á67&VV‚Ú«Á67&VVÓ˚…ß∑&ˆw&W72Á67&VVÁ”¬˜‚¢ÁV∆«–¢∑&ˆw&W72Ê÷W76vRÚ«Ê÷W76v^˚…ß∑&ˆw&W72Ê÷W76vW”¬˜‚¢ÁV∆«–¢¬˜6V7Fñˆ„‡¢ì∞ß–†¶gVÊ7Fñˆ‚ñ◊˜'E7FvT∆&V¬á7FvS¢ñ◊˜'E&ˆw&W75≤'7FvR%“í∞¢6ˆÁ7B∆&V«3¢&V6˜&Cƒñ◊˜'E&ˆw&W75≤'7FvR%“¬7G&ñÊs‚“∞¢ñF∆S¢.zÿû[ËR"¿¢&VFñÊs¢.ä˚æX˘nih~Kªb"¿¢&VGì¢.ä˚æX˘nZËŒhâ"¿¢6Vv÷VÁFñÊs¢.j⁄>Y éXànjÎR"¿¢7&VFñÊu˜6W76ñˆ„¢.Xâæ[ª¢6W76ñˆ‚"¿¢W∆ˆFñÊs¢.KàÆK K©z∫Ú"¿¢6fñÊuˆ÷ÊñfW7C¢.K˘ﬁZŸÇ÷ÊñfW7B"¿¢6fñÊuˆ66ÜS¢.K˘ﬁZŸéi ŒiÀÆ{…>ZŸÇ"¿¢FˆÊS¢.ZËŒhâ"¿¢fñ∆VC¢.ZKãJR ¢”∞¢&WGW&‚∆&V«5∑7FvU”∞ß–†¶gVÊ7Fñˆ‚f˜&÷D'óFW2Ü'óFW3¢ÁV÷&W"í∞¢ñbÜ'óFW2¬#Bí&WGW&‚G∂'óFW7“&∞¢ñbÜ'óFW2¬#B¢#Bí&WGW&‚G≤Ü'óFW2Ú#BíÁFÙfóÜVBÉó“¥&∞¢&WGW&‚G≤Ü'óFW2Ú#BÚ#BíÁFÙfóÜVBÉ"ó“‘&∞ß–†¶gVÊ7Fñˆ‚ÊWáDg&÷RÇí∞¢&WGW&‚ÊWr&ˆ÷ó6S«fˆñC‚Çá&W6ˆ«fRí”‚∞¢ñbáGóVˆbvñÊF˜r””“'VÊFVfñÊVB"í&WGW&‚&W6ˆ«fRÇì∞¢vñÊF˜rÁ6WEFñ÷V˜WBá&W6ˆ«fR¬ì∞¢“ì∞ß–†¶gVÊ7Fñˆ‚vóFÖFñ÷V˜WC≈C‚á&ˆ÷ó6S¢&ˆ÷ó6S≈C‚¬Fñ÷V˜WD◊3¢ÁV÷&W"¬÷W76vS¢7G&ñÊrì¢&ˆ÷ó6S≈C‚∞¢&WGW&‚ÊWr&ˆ÷ó6S≈C‚Çá&W6ˆ«fR¬&V¶V7Bí”‚∞¢6ˆÁ7BFñ÷W"“vñÊF˜rÁ6WEFñ÷V˜WBÇÇí”‚&V¶V7BÜÊWrW'&˜"Ü÷W76vRíí¬Fñ÷V˜WD◊2ì∞¢&ˆ÷ó6RÁFÜV‚Ä¢áf«VRí”‚∞¢vñÊF˜rÊ6∆V%Fñ÷V˜WBáFñ÷W"ì∞¢&W6ˆ«fRáf«VRì∞¢“¿¢ÜW'&˜"í”‚∞¢vñÊF˜rÊ6∆V%Fñ÷V˜WBáFñ÷W"ì∞¢&V¶V7BÜW'&˜"ì∞¢–¢ì∞¢“ì∞ß–†¶gVÊ7Fñˆ‚&VEFWáDfñ∆RÜfñ∆S¢fñ∆Rì¢&ˆ÷ó6S«7G&ñÊs‚∞¢&WGW&‚ÊWr&ˆ÷ó6RÇá&W6ˆ«fR¬&V¶V7Bí”‚∞¢6ˆÁ7B&VFW"“ÊWrfñ∆U&VFW"Çì∞¢&VFW"ÊˆÊ∆ˆB“Çí”‡¢GóVˆb&VFW"Á&W7V«B””“'7G&ñÊr ¢Ú&W6ˆ«fRá&VFW"Á&W7V«Bê¢¢&V¶V7BÜÊWrW'&˜"Ç%FWáBfñ∆RFñBÊ˜BFV6ˆFR27G&ñÊr"íì∞¢&VFW"ÊˆÊW'&˜"“Çí”‚&V¶V7Bá&VFW"ÊW'&˜"ÛÚÊWrW'&˜"Ç%FWáBfñ∆R&VBfñ∆VB"íì∞¢&VFW"Á&VD5FWáBÜfñ∆R¬%UDb”Ç"ì∞¢“ì∞ß–†¶gVÊ7Fñˆ‚FW&ófU6˜W&6TVÊGˆñÁD&6RÇì¢7G&ñÊr∞¢ñbáGóVˆbvñÊF˜r””“'VÊFVfñÊVB"í&WGW&‚"˜6˜W&6R#∞¢6ˆÁ7B÷F6Ç“vñÊF˜rÊ∆ˆ6Fñˆ‚ÁFÜÊ÷RÊ÷F6ÇÇı¬ˆ÷7¬ÚÖµ‚ı“≤íÚì∞¢ñbÇ÷F6Çí&WGW&‚"˜6˜W&6R#∞¢&WGW&‚˜6˜W&6RÚG∂÷F6Ö≥◊÷∞ß–†¶gVÊ7Fñˆ‚'Vñ∆D∆ófU&VFñÊt˜W&Fñˆ‰ñBÄ¢6W76ñˆ‰ñC¢7G&ñÊr¿¢˜6óFñˆ‰∂ñÊC¢7G&ñÊr¿¢˜6óFñˆ‰ñÊFWÉ¢ÁV÷&W"¿¢÷ˆFS¢7G&ñÊr¿¢∆VÊwFÉ¢7G&ñÊp¢ì¢7G&ñÊr∞¢&WGW&‚∆ófR“G∑6W76ñˆ‰ñG““G∑˜6óFñˆ‰∂ñÊG““G∑˜6óFñˆ‰ñÊFWá““G∂÷ˆFW““G∂∆VÊwFá÷∞ß–†¶gVÊ7Fñˆ‚VÁ7W&U6W76ñˆ‰FVfV«G2á6W76ñˆ„¢&VFñÊu6W76ñˆ‚ì¢&VFñÊu6W76ñˆ‚∞¢&WGW&‚∞¢‚‚Á6W76ñˆ‚¿¢6W76ñˆÂ&VfW&VÊ6W3†¢6W76ñˆ‚Á6W76ñˆÂ&VfW&VÊ6W2ÛÚ7G'V7GW&VD6∆ˆÊRÑDTdT≈Eı4U54îÙÂı$TdU$T‰4U2í¿¢6˜W&6T÷ÊñfW7C¢6W76ñˆ‚Á6˜W&6T÷ÊñfW7BÛÚÁV∆¿¢”∞ß–†¶gVÊ7Fñˆ‚÷W&vT&ˆˆ∑6ÜV∆e6Ê6Ü˜BÄ¢7W'&VÁC¢&ˆˆ∑6ÜV∆dóFV’µ“¿¢ñÊ6ˆ÷ñÊs¢&ˆˆ∑6ÜV∆dóFV’µ“¿¢&˜FV7FVE6W76ñˆ‰ñG3¢&VFˆÊ«ï6WC«7G&ñÊs‡¢ì¢&ˆˆ∑6ÜV∆dóFV’µ“∞¢6ˆÁ7BñÊ6ˆ÷ñÊtñG2“ÊWr6WBÜñÊ6ˆ÷ñÊrÊ÷ÇÜóFV“í”‚óFV“Á6W76ñˆ‚ÊñBíì∞¢6ˆÁ7B7W'&VÁD'îñB“ÊWr÷Ü7W'&VÁBÊ÷ÇÜóFV“í”‚∂óFV“Á6W76ñˆ‚ÊñB¬óFV’“íì∞¢6ˆÁ7B&˜FV7FVDóFV◊2“7W'&VÁBÊfñ«FW"Ä¢ÜóFV“í”‚&˜FV7FVE6W76ñˆ‰ñG2ÊÜ2ÜóFV“Á6W76ñˆ‚ÊñBíbbñÊ6ˆ÷ñÊtñG2ÊÜ2ÜóFV“Á6W76ñˆ‚ÊñBê¢ì∞¢6ˆÁ7B÷W&vVDñÊ6ˆ÷ñÊr“ñÊ6ˆ÷ñÊrÊ÷ÇÜóFV“í”‚∞¢6ˆÁ7B&Wfñ˜W2“7W'&VÁD'îñBÊvWBÜóFV“Á6W76ñˆ‚ÊñBì∞¢ñbÇ&Wfñ˜W2«¬óFV“Á6˜W&6Tfñ∆&ñ∆óGí”“'VÊ∂Ê˜v‚"í&WGW&‚óFV”∞¢&WGW&‚≤‚‚ÊóFV“¬6˜W&6Tfñ∆&ñ∆óGì¢&Wfñ˜W2Á6˜W&6Tfñ∆&ñ∆óGí”∞¢“ì∞¢&WGW&‚≤‚‚Á&˜FV7FVDóFV◊2¬‚‚Ê÷W&vVDñÊ6ˆ÷ñÊu”∞ß–†¶gVÊ7Fñˆ‚÷W&vT˜V‰˜WGWBÄ¢7W'&VÁC¢˜V‰˜WGWB¬VÊFVfñÊVB¿¢ñÊ6ˆ÷ñÊs¢˜V‰˜WGWB¬VÊFVfñÊVB¿¢÷ˆFS¢''Fñ¬"¬&WFÜ˜&óFFófR ¢ì¢˜V‰˜WGWB¬VÊFVfñÊVB∞¢6ˆÁ7BÊWáB“Ê˜&÷∆ó¶T˜V‰˜WGWBÜñÊ6ˆ÷ñÊrì∞¢ñbÇÊWáBí&WGW&‚7W'&VÁC∞¢6ˆÁ7B&Wfñ˜W2“Ê˜&÷∆ó¶T˜V‰˜WGWBÜ7W'&VÁBì∞¢ñbÇ&Wfñ˜W2í&WGW&‚ÊWáC∞†¢6ˆÁ7B÷W&vVC¢˜V‰˜WGWB“∞¢‚‚Á&Wfñ˜W2¿¢‚‚ÊÊWá@¢”∞¢ñbÜ÷ˆFR””“''Fñ¬"í∞¢÷W&vVBÊ&ˆˆ∑6ÜV∆e6W76ñˆÁ2“&W6W'fU&ñ6ÜW%6W76ñˆÁ2Ä¢&Wfñ˜W2Ê&ˆˆ∑6ÜV∆e6W76ñˆÁ2ÛÚ&Wfñ˜W2Á&V6VÁE6W76ñˆÁ2¿¢ÊWáBÊ&ˆˆ∑6ÜV∆e6W76ñˆÁ0¢ì∞¢÷W&vVBÁ&V6VÁE6W76ñˆÁ2“&W6W'fU&ñ6ÜW%6W76ñˆÁ2Ä¢&Wfñ˜W2Á&V6VÁE6W76ñˆÁ2ÛÚ&Wfñ˜W2Ê&ˆˆ∑6ÜV∆e6W76ñˆÁ2¿¢ÊWáBÁ&V6VÁE6W76ñˆÁ0¢ì∞¢ñbÄ¢&Wfñ˜W2Á&VFñÊu&V6˜&G2b`¢&Wfñ˜W2Á&VFñÊu&V6˜&G2Ê∆VÊwFÇ‚b`¢ÇÊWáBÁ&VFñÊu&V6˜&G2«¬ÊWáBÁ&VFñÊu&V6˜&G2Ê∆VÊwFÇ””“ê¢í∞¢÷W&vVBÁ&VFñÊu&V6˜&G2“&Wfñ˜W2Á&VFñÊu&V6˜&G3∞¢–¢–¢&WGW&‚÷W&vVC∞ß–†¶gVÊ7Fñˆ‚&W6W'fU&ñ6ÜW%6W76ñˆÁ2Ä¢&Wfñ˜W3†¢¬'&ì≈6W76ñˆ‰'VÊF∆Rb≤66ÜU7FFSÛ¢7G&ñÊr”‡¢¬VÊFVfñÊVB¿¢ÊWáC†¢¬'&ì≈6W76ñˆ‰'VÊF∆Rb≤66ÜU7FFSÛ¢7G&ñÊr”‡¢¬VÊFVfñÊV@¢í∞¢ñbÇ&Wfñ˜W2«¬&Wfñ˜W2Ê∆VÊwFÇ””“í&WGW&‚ÊWáC∞¢ñbÇÊWáB«¬ÊWáBÊ∆VÊwFÇ””“í&WGW&‚&Wfñ˜W3∞¢6ˆÁ7B&Wfñ˜W4Ü5&ñ6Ö6W76ñˆ‚“&Wfñ˜W2Á6ˆ÷RÇÜóFV“í”‚óFV“Ê66ÜU7FFR”“'7V÷÷'í"ì∞¢6ˆÁ7BÊWáDÜ5&ñ6Ö6W76ñˆ‚“ÊWáBÁ6ˆ÷RÇÜóFV“í”‚óFV“Ê66ÜU7FFR”“'7V÷÷'í"ì∞¢&WGW&‚&Wfñ˜W4Ü5&ñ6Ö6W76ñˆ‚bbÊWáDÜ5&ñ6Ö6W76ñˆ‚Ú&Wfñ˜W2¢ÊWáC∞ß–†¶gVÊ7Fñˆ‚Ê˜&÷∆ó¶T˜V‰˜WGWBÜ˜WGWC¢˜V‰˜WGWB¬VÊFVfñÊVBì¢˜V‰˜WGWB¬VÊFVfñÊVB∞¢ñbÄ¢˜WGWB«¿¢'&íÊó4'&íÜ˜WGWBÊ&ˆˆ∑6ÜV∆e6W76ñˆÁ2í«¿¢'&íÊó4'&íÜ˜WGWBÁ&V6VÁE6W76ñˆÁ2í«¿¢'&íÊó4'&íÜ˜WGWBÊ&ˆˆ∑6ÜV∆bê¢í∞¢&WGW&‚˜WGWC∞¢–†¢6ˆÁ7B&ˆˆ∑6ÜV∆e6W76ñˆÁ2“˜WGWBÊ&ˆˆ∑6ÜV∆bÊ÷ÇÜóFV“í”‚∞¢6ˆÁ7BWFFVDB“óFV“ÁWFFVDBÛÚÊWrFFRÉíÁFÙï4ı7G&ñÊrÇì∞¢6ˆÁ7B˜6óFñˆ‰ñÊFWÇ–¢óFV“Ê7W'&VÁE˜6óFñˆ‰ñÊFWÇÛÚ'6U˜6óFñˆ‰ñÊFWÇÜóFV“Ê7W'&VÁE˜6óFñˆ‚íÛÚ∞¢&WGW&‚∞¢6W76ñˆ„¢∞¢ñC¢óFV“ÊñB¿¢FóF∆S¢óFV“ÁFóF∆R¿¢GóS¢óFV“ÁGóRÛÚÇ&Ê˜fV¬"26ˆÁ7Bí¿¢7FGW3¢óFV“Á7FGW2ÛÚÇ&7FófR"26ˆÁ7Bí¿¢W6W$7W'&VÁE˜6óFñˆ„¢∞¢∂ñÊC¢'&w&Ç"26ˆÁ7B¿¢ñÊFWÉ¢˜6óFñˆ‰ñÊFWÇ¿¢‚‚‚ÜóFV“Ê7W'&VÁE˜6óFñˆÂF˜F¬”“VÊFVfñÊV@¢Ú≤F˜F√¢óFV“Ê7W'&VÁE˜6óFñˆÂF˜F¬–¢¢∑“í¿¢∆&V√¢óFV“Ê7W'&VÁE˜6óFñˆ‚ÛÚz ¬G∑˜6óFñˆ‰ñÊFWá“öV ¢“¿¢76ó7FÁE7ñÊ6VE˜6óFñˆ„¢ÁV∆¬¿¢∆ófU&VFñÊtVÊ&∆VC¢f«6R¿¢6W76ñˆÂ&VfW&VÊ6W3¢7G'V7GW&VD6∆ˆÊRÑDTdT≈Eı4U54îÙÂı$TdU$T‰4U2í¿¢6˜W&6T÷ÊñfW7C¢ÁV∆¬¿¢7&VFVDC¢WFFVDB¿¢WFFVDB¿¢∆7E&VDC¢óFV“Ê∆7E&VDBÛÚWFFVD@¢“¿¢V˜FW3¢µ“¿¢&V7FñˆÁ3¢µ“¿¢&ˆˆ∂÷&∑3¢µ“¿¢66ÜU7FFS¢'7V÷÷'í ¢”∞¢“ì∞¢&WGW&‚∞¢‚‚Ê˜WGWB¿¢&ˆˆ∑6ÜV∆e6W76ñˆÁ2¿¢&V6VÁE6W76ñˆÁ3¢&ˆˆ∑6ÜV∆e6W76ñˆÁ2Á6∆ñ6RÉ¬ê¢”∞ß–†¶gVÊ7Fñˆ‚Ê˜&÷∆ó¶UFˆˆ≈&W7V«D˜WGWBá&W7V«C¢Fˆˆƒ6∆≈&W7V«Bì¢˜V‰˜WGWB¬VÊFVfñÊVB∞¢6ˆÁ7B&ófFT&ˆˆ∑6ÜV∆b“&W7V«BÂˆ÷WFÚÁ&ófFT&ˆˆ∑6ÜV∆c∞¢6ˆÁ7B˜WGWB“∞¢‚‚‚á&W7V«BÁ7G'V7GW&VD6ˆÁFVÁBÛÚ∑“í¿¢‚‚‚á&ófFT&ˆˆ∑6ÜV∆bbbGóVˆb&ófFT&ˆˆ∑6ÜV∆b””“&ˆ&¶V7B"Ú&ófFT&ˆˆ∑6ÜV∆b¢∑“ê¢”∞¢&WGW&‚Ê˜&÷∆ó¶T˜V‰˜WGWBÄ¢ˆ&¶V7BÊ∂Wó2Ü˜WGWBíÊ∆VÊwFÇ‚ÚÜ˜WGWB2˜V‰˜WGWBí¢VÊFVfñÊV@¢ì∞ß–†¶gVÊ7Fñˆ‚'6U˜6óFñˆ‰ñÊFWÇÜ∆&V√¢7G&ñÊr¬VÊFVfñÊVBì¢ÁV÷&W"¬VÊFVfñÊVB∞¢6ˆÁ7B÷F6Ç“∆&V√ÚÊ÷F6ÇÇı∆B≤Úì∞¢ñbÇ÷F6Çí&WGW&‚VÊFVfñÊVC∞¢6ˆÁ7BñÊFWÇ“ÁV÷&W"Á'6TñÁBÜ÷F6Ö≥“¬ì∞¢&WGW&‚ÁV÷&W"Êó4fñÊóFRÜñÊFWÇíÚñÊFWÇ¢VÊFVfñÊVC∞ß–†¶gVÊ7Fñˆ‚÷∂U˜6óFñˆ‚ÜñÊFWÉ¢ÁV÷&W"¬F˜F√Û¢ÁV÷&W"ì¢&VFñÊu˜6óFñˆ‚∞¢&WGW&‚∞¢∂ñÊC¢'&w&Ç"¿¢ñÊFWÇ¿¢‚‚‚áF˜F¬Ú≤F˜F¬“¢∑“í¿¢∆&V√¢z ¬G∂ñÊFWá“öV ¢”∞ß–†¶gVÊ7Fñˆ‚˜6óFñˆÂvóFÑ∂Ê˜vÂF˜F¬á˜6óFñˆ„¢&VFñÊu˜6óFñˆ‚¬F˜F√¢ÁV÷&W"ì¢&VFñÊu˜6óFñˆ‚∞¢&WGW&‚∞¢‚‚Á7G'V7GW&VD6∆ˆÊRá˜6óFñˆ‚í¿¢‚‚‚áF˜F¬‚Ú≤F˜F√¢˜6óFñˆ‚ÁF˜F¬ÛÚF˜F¬“¢∑“ê¢”∞ß–†¶gVÊ7Fñˆ‚6˜'E&VFñÊu&V6˜&G2á&V6˜&G3¢&VFñÊu&V6˜&Eµ“ì¢&VFñÊu&V6˜&Eµ“∞¢&WGW&‚≤‚‚Á&V6˜&G5“Á6˜'BÇÜ∆VgB¬&ñváBí”‚&ñváBÊVÊFVDBÊ∆ˆ6∆T6ˆ◊&RÜ∆VgBÊVÊFVDBíì∞ß–†¶gVÊ7Fñˆ‚&VD∆ñ'&'ï6∂ñ‚Çì¢∆ñ'&'ï6∂ñ‚∞¢G'í∞¢6ˆÁ7B7F˜&VB“vñÊF˜rÊ∆ˆ6≈7F˜&vRÊvWDóFV“Ñƒî%$%ïı4¥îÂı5Dı$tUÙ¥Uíì∞¢ñbÄ¢7F˜&VB””“&&«VR"«¿¢7F˜&VB””“'ñÊ≤"«¿¢7F˜&VB””“&&VñvR"«¿¢7F˜&VB””“&w&VV‚ ¢í∞¢&WGW&‚7F˜&VC∞¢–¢“6F6Ç∞¢ÚÚ7F˜&vRó2˜FñˆÊ¬ñÁ6ñFRV÷&VFFVBÜ˜7G2‡¢–¢&WGW&‚&&«VR#∞ß–†¶gVÊ7Fñˆ‚f˜&÷EvUFÜ˜VváG2áV˜FW3¢V˜FUµ“í∞¢&WGW&‚V˜FW0¢Ê÷Ä¢áV˜FR¬ñÊFWÇí”‡¢h;>k9RG∂ñÊFWÇ≤’∆ÓXâ.{´˛˚…Æ(	¬G∑V˜FRÊ6ˆÁFVÁBÁ&W∆6RÇı«2≤ˆr¬""íÁG&ñ“Çóﬁ(	’∆Óhây®Nh;>k9^˚…¢G∑V˜FRÊÊ˜FW÷ ¢ê¢Ê¶ˆñ‚Ç%∆Â∆‚"ì∞ß–†¶gVÊ7Fñˆ‚'Vñ∆D7W'&VÁEvU&WVW7BÜñÁWC¢∞¢FóF∆S¢7G&ñÊs∞¢vS¢ÁV÷&W#∞¢Ü56V∆V7FVEFWáC¢&ˆˆ∆V„∞ß“í∞¢&WGW&‚ñÁWBÊÜ56V∆V7FVEFWá@¢Úhâj⁄>Y éä˚æ8¢G∂ñÁWBÁFóF∆Wﬁ8æz ¬G∂ñÁWBÁvW“ö^˚»Œä˚~X˙ÆYπÓ[©NhâòûKäﬁy®NX˙^ZŸ8& ¢¢hâj⁄>Y éä˚æ8¢G∂ñÁWBÁFóF∆Wﬁ8æz ¬G∂ñÁWBÁvW“ö^˚»Œä˚~yªNhÍ^Y(ŒhâàÆã˘ûKàö^8&∞ß–†¶gVÊ7Fñˆ‚'Vñ∆E6Ü&Tf∆∆&6µ&ˆ◊BÜñÁWC¢∞¢&ˆ◊C¢7G&ñÊs∞¢7W'&VÁEFWáC¢7G&ñÊs∞¢6fVEFÜ˜VváG3¢7G&ñÊs∞ß“í∞¢ñbÜñÁWBÁ6fVEFÜ˜VváG2í∞¢&WGW&‚∞¢ñÁWBÁ&ˆ◊B¿¢.8	X[ŒZÎûjä[»˛X[ä˚æãXNiiû˚…ÆX˙ÆyJéK®Óynäz>˚»Œä˚~KàﬁähZHﬁã˚8	"¿¢ñÁWBÁ6fVEFÜ˜VváG2Á6∆ñ6RÉ¬EÛê¢“Ê¶ˆñ‚Ç%∆Â∆‚"ì∞¢–¢&WGW&‚∞¢ñÁWBÁ&ˆ◊B¿¢.8	X[ŒZÎûjä[»˛i Œö^à®.òû˚…ÆX˙ÆyJéK®Óynäz>˚»Œä˚~KàﬁähZHﬁã˚8	"¿¢6ˆ◊7E&VFñÊtWÜ6W'BÜñÁWBÊ7W'&VÁEFWáBê¢“Ê¶ˆñ‚Ç%∆Â∆‚"ì∞ß–†¶gVÊ7Fñˆ‚6ˆ◊7E&VFñÊtWÜ6W'BáFWáC¢7G&ñÊr¬÷Ñ∆VÊwFÇ“Û#í∞¢6ˆÁ7BÊ˜&÷∆ó¶VB“FWáBÁ&W∆6RÇı«2≤ˆr¬""íÁG&ñ“Çì∞¢ñbÜÊ˜&÷∆ó¶VBÊ∆VÊwFÇ√“÷Ñ∆VÊwFÇí&WGW&‚Ê˜&÷∆ó¶VC∞¢&WGW&‚G∂Ê˜&÷∆ó¶VBÁ6∆ñ6RÉ¬÷Ñ∆VÊwFÇíÁG&ñ‘VÊBÇóﬁ(
n(
f∞ß–†¶7ñÊ2gVÊ7Fñˆ‚&V÷V÷&W$Ê˜fV¬Ä¢6W76ñˆ„¢&VFñÊu6W76ñˆ‚¿¢6˜W&6UFWáC¢7G&ñÊr¿¢6áVÊ∑3¢7G&ñÊuµ“¿¢6˜W&6T÷ÊñfW7C¢6˜W&6T÷ÊñfW7@¢í∞¢vóB66ÜRÁWBÜ7&VFTÊ˜fVƒ∆ˆ6ƒ66ÜRá6W76ñˆ‚¬6˜W&6UFWáB¬6áVÊ∑2¬6˜W&6T÷ÊñfW7Bíì∞ß–†¶gVÊ7Fñˆ‚7&VFTÊ˜fVƒ∆ˆ6ƒ66ÜRÄ¢6W76ñˆ„¢&VFñÊu6W76ñˆ‚¿¢6˜W&6UFWáC¢7G&ñÊr¿¢6áVÊ∑3¢7G&ñÊuµ“¿¢6˜W&6T÷ÊñfW7C¢6˜W&6T÷ÊñfW7@¢ì¢Ê˜fVƒ∆ˆ6ƒ66ÜR∞¢&WGW&‚∞¢÷WFFF¢∞¢6W76ñˆ‰ñC¢6W76ñˆ‚ÊñB¿¢GóS¢&Ê˜fV¬"¿¢FóF∆S¢6W76ñˆ‚ÁFóF∆R¿¢66ÜUfW'6ñˆ„¢"¿¢&V÷V÷&W&VC¢G'VR¿¢óFV‘6˜VÁC¢6áVÊ∑2Ê∆VÊwFÇ¿¢6˜W&6T÷ÊñfW7B¿¢&˜Üñ÷FT'óFW3¢ÊWr&∆ˆ"Ö∑6˜W&6UFWáE“íÁ6ó¶R¿¢WFFVDC¢ÊWrFFRÇíÁFÙï4ı7G&ñÊrÇê¢“¿¢6˜W&6UFWáB¿¢6áVÊ∑0¢”∞ß–†¶7ñÊ2gVÊ7Fñˆ‚&W7F˜&TÊ˜fVƒg&ˆ‘6∆˜VDˆÊ6RÄ¢6∆˜VE6˜W&6T6∆ñVÁC¢6∆˜VE6˜W&6T6∆ñVÁB¿¢6˜W&6TVÊGˆñÁD&6S¢7G&ñÊr¿¢6W76ñˆ„¢&VFñÊu6W76ñˆ‚¿¢Fñ÷V˜WD◊2“uÛ ¢ì¢&ˆ÷ó6S≈&W7F˜&VDÊ˜fV√‚∞¢6ˆÁ7B∂Wí“6∆˜VE&W7F˜&T∂Wíá6˜W&6TVÊGˆñÁD&6R¬6W76ñˆ‚ì∞¢6ˆÁ7B7FófT¶ˆ"“6∆˜VE&W7F˜&T¶ˆ'2ÊvWBÜ∂Wíì∞¢ñbÜ7FófT¶ˆ"í&WGW&‚7FófT¶ˆ#∞†¢6ˆÁ7B¶ˆ"“Ü7ñÊ2Çí”‚∞¢6ˆÁ7B&W7F˜&VB“vóBvóFÖFñ÷V˜WBÄ¢6∆˜VE6˜W&6T6∆ñVÁBÁ&W7F˜&TÊ˜fV≈6˜W&6Rá≤6W76ñˆ‰ñC¢6W76ñˆ‚ÊñB“í¿¢Fñ÷V˜WD◊2¿¢&6∆˜VB6˜W&6R&W7F˜&RFñ÷VB˜WB ¢ì∞¢6ˆÁ7B&W7F˜&VD6áVÊ∑2“7∆óDÊ˜fV≈FWáDf˜%fW'6ñˆ‚Ä¢&W7F˜&VBÁ6˜W&6UFWáB¿¢&W7F˜&VBÁ6˜W&6T÷ÊñfW7BÁ6Vv÷VÁFFñˆÂfW'6ñˆ‡¢ì∞¢6ˆÁ7B∆ˆ6ƒ÷ÊñfW7B“∞¢‚‚Á&W7F˜&VBÁ6˜W&6T÷ÊñfW7B¿¢&w&Ñ6˜VÁC¢&W7F˜&VD6áVÊ∑2Ê∆VÊwFÄ¢”∞¢6ˆÁ7B&W7F˜&VDfñ∆&ñ∆óGí“vWE6˜W&6Tfñ∆&ñ∆óGíÄ¢&W7F˜&VBÁ6˜W&6T÷ÊñfW7B¿¢∆ˆ6ƒ÷ÊñfW7@¢ì∞¢ñbá&W7F˜&VDfñ∆&ñ∆óGí”“&fñ∆&∆Uˆ∆ˆ6¬"í∞¢Fá&˜rÊWrW'&˜"Ç%&W7F˜&VB6˜W&6RFñBÊ˜B÷F6ÇóG2÷ÊñfW7B"ì∞¢–¢6ˆÁ7B&W7F˜&VE6W76ñˆ‚“∞¢‚‚Á6W76ñˆ‚¿¢6˜W&6T÷ÊñfW7C¢&W7F˜&VBÁ6˜W&6T÷ÊñfW7@¢”∞¢6ˆÁ7B∆ˆ6ƒ66ÜR“7&VFTÊ˜fVƒ∆ˆ6ƒ66ÜRÄ¢&W7F˜&VE6W76ñˆ‚¿¢&W7F˜&VBÁ6˜W&6UFWáB¿¢&W7F˜&VD6áVÊ∑2¿¢&W7F˜&VBÁ6˜W&6T÷ÊñfW7@¢ì∞¢6∆˜VE&W7F˜&VE6˜W&6W2Á6WBÜ∂Wí¬∆ˆ6ƒ66ÜRì∞¢vóB66ÜRÁWBÜ∆ˆ6ƒ66ÜRíÊ6F6ÇÇÇí”‚VÊFVfñÊVBì∞¢&WGW&‚∞¢6W76ñˆ„¢&W7F˜&VE6W76ñˆ‚¿¢6˜W&6Tfñ∆&ñ∆óGì¢&fñ∆&∆Uˆ∆ˆ6¬"26ˆÁ7B¿¢∆ˆ6ƒ66ÜP¢”∞¢“íÇì∞†¢6∆˜VE&W7F˜&T¶ˆ'2Á6WBÜ∂Wí¬¶ˆ"ì∞¢G'í∞¢&WGW&‚vóB¶ˆ#∞¢“fñÊ∆«í∞¢ñbÜ6∆˜VE&W7F˜&T¶ˆ'2ÊvWBÜ∂Wíí””“¶ˆ"í∞¢6∆˜VE&W7F˜&T¶ˆ'2ÊFV∆WFRÜ∂Wíì∞¢–¢–ß–†¶gVÊ7Fñˆ‚6∆˜VE&W7F˜&T∂Wíá6˜W&6TVÊGˆñÁD&6S¢7G&ñÊr¬6W76ñˆ„¢&VFñÊu6W76ñˆ‚í∞¢&WGW&‚∞¢6˜W&6TVÊGˆñÁD&6R¿¢6W76ñˆ‚ÊñB¿¢6W76ñˆ‚Á6˜W&6T÷ÊñfW7CÚÊ6ˆÁFVÁDÜ6ÇÛÚ'VÊ∂Ê˜v‚ ¢“Ê¶ˆñ‚Ç#¢"ì∞ß–†¶gVÊ7Fñˆ‚vWE6˜W&6T6ˆÁFWáBá6˜W&6T÷ÊñfW7C¢6˜W&6T÷ÊñfW7B¬ÁV∆¬¬VÊFVfñÊVBí∞¢ñbÇ6˜W&6T÷ÊñfW7Bí&WGW&‚VÊFVfñÊVC∞¢&WGW&‚∞¢6ˆÁFVÁDÜ6É¢6˜W&6T÷ÊñfW7BÊ6ˆÁFVÁDÜ6Ç¿¢6Vv÷VÁFFñˆÂfW'6ñˆ„¢6˜W&6T÷ÊñfW7BÁ6Vv÷VÁFFñˆÂfW'6ñˆ‚¿¢‚‚‚á6˜W&6T÷ÊñfW7BÁ&w&Ñ6˜VÁB”“VÊFVfñÊV@¢Ú≤&w&Ñ6˜VÁC¢6˜W&6T÷ÊñfW7BÁ&w&Ñ6˜VÁB–¢¢∑“í¿¢”∞ß–†¶gVÊ7Fñˆ‚6˜W&6U7ñÊ4&∆ˆ6∂VD÷W76vRá6˜W&6Tfñ∆&ñ∆óGì¢6˜W&6Tfñ∆&ñ∆óGíí∞¢ñbÄ¢6˜W&6Tfñ∆&ñ∆óGí””“&∆ˆ6≈ˆˆÊ«ïˆ÷ó76ñÊr"«¿¢6˜W&6Tfñ∆&ñ∆óGí””“&6∆˜VEˆ÷ó76ñÊr"«¿¢6˜W&6Tfñ∆&ñ∆óGí””“&6∆˜VE˜&W7F˜&Uˆfñ∆VB ¢í∞¢&WGW&‚.[Ÿ>XòﬁäÎÓZH~{ÀÆ[	j⁄>ih~{…>ZŸé˚»Œä˚~òxﬁikZ˚ŒXZ^YŒKàKªﬁXh^ZÎûYÓXhﬁYŒj⁄^8"#∞¢–¢ñbá6˜W&6Tfñ∆&ñ∆óGí””“&÷ó6÷F6Ç"í∞¢&WGW&‚.[Ÿ>Xòﬁj⁄>ih~xòéi ŒKàÓXÈÚ6W76ñˆ‚KàﬁKàà{N˚»ŒKàﬁà;ﬁàzÆX™éä^ä˚Ó8"#∞¢–¢ñbá6˜W&6Tfñ∆&ñ∆óGí””“'6Vv÷VÁFFñˆÂˆ÷ó6÷F6Ç"í∞¢&WGW&‚.[Ÿ>Xòﬁj⁄>ih~XànjÎ^KàÓXÈÚ6W76ñˆ‚KàﬁKàà{N˚»ŒKàﬁà;ﬁàzÆX™éä^ä˚Ó8"#∞¢–¢&WGW&‚.j⁄>ih~i⁄^k©[	Æi Æö®Œä¯˚»Œi®.i{nKàﬁà;ﬁàzÆX™éä^ä˚Ó8"#∞ß–†¶gVÊ7Fñˆ‚6˜W&6U&Vñ◊˜'D÷W76vRá6˜W&6Tfñ∆&ñ∆óGì¢6˜W&6Tfñ∆&ñ∆óGíí∞¢ñbÄ¢6˜W&6Tfñ∆&ñ∆óGí””“&∆ˆ6≈ˆˆÊ«ïˆ÷ó76ñÊr"«¿¢6˜W&6Tfñ∆&ñ∆óGí””“&6∆˜VEˆ÷ó76ñÊr"«¿¢6˜W&6Tfñ∆&ñ∆óGí””“&6∆˜VE˜&W7F˜&Uˆfñ∆VB ¢í∞¢&WGW&‚.ã˘ûi ŒKöny®Nã˘æ[™n[{.YŒj⁄^˚»ŒKÿn[Ÿ>XòﬁäÎÓZH~ã˘ék*i»ûX˙˛yJéj⁄>ih~8.ä˚~òxﬁikZ˚ŒXZ^YÓYŒj⁄^XãzxK´ÆK©z∫˛8"#∞¢–¢ñbá6˜W&6Tfñ∆&ñ∆óGí””“&÷ó6÷F6Ç"í∞¢&WGW&‚.[Ÿ>Xòﬁj⁄>ih~xòéi ŒKàÓXÈÚ6W76ñˆ‚KàﬁKàà{N˚»ŒX˙˛à;ﬁZ˚Œà{NjÎ^âﬁôIûKÿﬁ8.ä˚~òxﬁikZ˚ŒXZ^j⁄>zÓxòéi Œ8"#∞¢–¢ñbá6˜W&6Tfñ∆&ñ∆óGí””“'6Vv÷VÁFFñˆÂˆ÷ó6÷F6Ç"í∞¢&WGW&‚.[Ÿ>XòﬁXh^ZÎûy®NXànjÎ^xòéi ŒKàﬁKàà{N˚»Œä˚~òxﬁikZ˚ŒXZ^hânòxﬁikXànjÎ^8"#∞¢–¢&WGW&‚.j⁄>ih~x´nh[	Æi Æö®Œä¯˚»Œä˚~Y é[Ÿ>XòﬁäÎÓZH~òxﬁikZ˚ŒXZ^Xh^ZÎûZËŒhâj
ö®Œ8"#∞ß–†