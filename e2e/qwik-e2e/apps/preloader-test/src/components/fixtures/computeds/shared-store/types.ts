export type ListStore = {
  filter: string;
  rows: { id: number; name: string }[];
  probe?: object;
};

export type Counts = { taskRuns?: number; looks?: number };
