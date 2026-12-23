/**
 * DELHI TIRRI 6283-IC DVD / USB PLAYLIST MANIFEST (10 DROP-IN SLOTS)
 * ------------------------------------------------------------------
 * Drop your own .mp3 / .wav / .ogg files into `public/songs/` named
 * `track1.mp3` through `track10.mp3` (or rename/add more entries below).
 * The DVD deck auto-detects every real file you drop in, skips empty
 * slots when pressing Q / N / [ / ], and automatically advances to the
 * next song when the current track finishes playing.
 */
export interface DvdTrackEntry {
  id: string;
  title: string;
  url: string;
  fallbackBpm: number;
  fallbackPattern: 0 | 1 | 2 | 3;
  isUserUploaded?: boolean;
}

export const DEFAULT_DVD_PLAYLIST: DvdTrackEntry[] = [
  {
    id: 'slot-1',
    title: 'CD-01: 8-Parche',
    url: '/songs/8-Parche.mp3',
    fallbackBpm: 126,
    fallbackPattern: 0,
  },
  {
    id: 'slot-2',
    title: 'CD-02: 295',
    url: '/songs/295.mp3',
    fallbackBpm: 134,
    fallbackPattern: 1,
  },
  {
    id: 'slot-3',
    title: 'CD-03: Amplifier',
    url: '/songs/Amplifier.mp3',
    fallbackBpm: 118,
    fallbackPattern: 2,
  },
  {
    id: 'slot-4',
    title: 'CD-04: Cheques',
    url: '/songs/Cheques.mp3',
    fallbackBpm: 140,
    fallbackPattern: 3,
  },
  { id: 'slot-5', title: 'CD-05: Born-To-Shine', url: '/songs/Born-To-Shine.mp3', fallbackBpm: 128, fallbackPattern: 0 },
  { id: 'slot-6', title: 'CD-06: Maruti', url: '/songs/Maruti.mp3', fallbackBpm: 132, fallbackPattern: 1 },
  { id: 'slot-7', title: 'CD-07: Russian-Bandana', url: '/songs/Russian-Bandana.mp3', fallbackBpm: 122, fallbackPattern: 2 },
  { id: 'slot-8', title: 'CD-08: Winning-Speech', url: '/songs/Winning-Speech.mp3', fallbackBpm: 138, fallbackPattern: 3 },
];
