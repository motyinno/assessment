/**
 * A small ASCII picture for each day, drawn in the day's header in the same
 * terminal style as the tree. Client-safe: plain text only.
 *
 * Colours come from the characters (see DayArt in day-hero.tsx):
 * `*` twinkles gold, `o` `@` are red baubles, `#` is pine, digits are blue.
 */

const art = (s: string) => s.replace(/^\n/, "").replace(/\n\s*$/, "").split("\n");

export const DAY_ART: Record<number, { lines: string[]; caption: string }> = {
  1: {
    caption: "maker week · 3 thumbnails per photo",
    lines: art(String.raw`
     ______________          *
    |  ___    (o)  |
    | /   \        |   +----+ +---+ +-+
    || (@) |       |   |    | |   | +-+
    | \___/        |   |    | +---+
    |______________|   +----+
       upload.jpg  -->  480  240  64
`),
  },
  2: {
    caption: "one link · two million followers",
    lines: art(String.raw`
      .------------------.     *
     /  o                 \
    |   sleigh.link/k3Xa9  |
     \                    /
      '--------._--------'
                 \
        ->  ->  -> )  2,000,000
`),
  },
  3: {
    caption: "thousands of guesses a second",
    lines: art(String.raw`
            .-----.           *
           / .---. \
           | |   | |      x  x
        .--'-'---'-'--.     x
        |     (@)     |   x   x
        |      |      |
        '-------------'   429 / captcha
`),
  },
  4: {
    caption: "order #1042 · where did it go?",
    lines: art(String.raw`
           ___________          *
          /    o     /|
         /__________/ |
         |  #1042   | |    ?
         |  ~~~~~~  | /      ?
         |__________|/   replica: 4s behind
`),
  },
  5: {
    caption: "3,000,000 pushes at 10:00",
    lines: art(String.raw`
              _(o)_            *
             /     \
            |  12   |    ))))
            | DEALS |    3,000,000
           /_________\
               (@)       10:00 sharp
`),
  },
  6: {
    caption: "clicked once · charged twice",
    lines: art(String.raw`
     .----------------------.     *
     | ))))     SLEIGHBELL  |
     |                      |
     | ****  ****  ****  42 |
     |  $49.00     x2  !!   |
     '----------------------'
`),
  },
  7: {
    caption: "gift for dad under $50",
    lines: art(String.raw`
            .---.              *
          /  _    \
         |  / \    |   gift for dad
         |  \_/    |   under $50_
          \       /
           '-._.-'\\
                   \\   2,000,000 products
`),
  },
  8: {
    caption: "23 december · on call",
    lines: art(String.raw`
       _..._        .--------------.
     .'   .-'       |   ON CALL    |   *
    /    /          |   23 DEC     |
    |   |           |  !! recs 30s |
     \   '-._       '--------------'
      '-.._.'        product pages ...
`),
  },
  9: {
    caption: "20,000 catches a second",
    lines: art(String.raw`
              \  |  /            *
           --  \ | /  --
          -------*-------
           --  / | \  --
              /  |  \
       total: 1,048,576   top 10 live
`),
  },
  10: {
    caption: "00:00 · the midnight sale",
    lines: art(String.raw`
           .-'''''''-.          *
         .'    12     '.
        :  11   |   1   :
        : 10    o       :
         '.  9      3 .'
           '-.._6_..-'
          00:00  x15 traffic
`),
  },
};
