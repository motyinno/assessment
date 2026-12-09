import type { DayMeta } from "../../types";

export const day01Meta: DayMeta = {
  day: 1,
  title: "Photo thumbnails",
  story: {
    from: "nika",
    message:
      "Welcome to Sleighbell — glad you made it before the season. Quick tour: Tom sells, Mila keeps customers happy, Gus keeps us up at night, and I keep the bill sane. Your first job is a real one: at 9:10 Tom opens Maker Week, and makers start uploading their holiday listings — ten times the usual photos, three thumbnails each. Keep uploads snappy and stay on budget. Ten working days from now is the midnight sale, and everything you build until then will be standing on that night.",
  },
  brief:
    "Makers upload product photos to Sleighbell, and every photo needs three thumbnails: for the catalog, the product page and the cart. Design how uploads get in and how thumbnails get made, without making anyone wait.",
  doc: {
    intro:
      "Makers upload product photos to Sleighbell, and every photo needs three thumbnails: for the catalog, the product page and the cart. Design how uploads get in and how thumbnails get made, without making anyone wait.",
    diagram: [
      { title: "Makers", subtitle: "upload a photo", shape: "pill", edge: "POST" },
      { title: "API", subtitle: "api.app", edge: "save" },
      { title: "Object storage", subtitle: "every image", shape: "db" },
    ],
    bullets: [
      "Each upload is stored as the original plus three resized copies.",
      "Making the three copies takes about 400 ms of CPU per photo.",
      "Users should see their upload accepted right away. A thumbnail may show up a little later.",
    ],
    facts: [
      { label: "Uploads per day", value: "3,500,000" },
      { label: "Peak uploads", value: "400 / s" },
      { label: "Thumbnail sizes", value: "3 × ~30 KB" },
      { label: "Original photo", value: "~2.5 MB" },
    ],
  },
};
