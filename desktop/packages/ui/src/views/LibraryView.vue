<script setup lang="ts">
import { exampleLibraryRows } from '../example/example-data.js';
import MockStamp from '../shell/MockStamp.vue';

/**
 * Entirely example data — material attachments are outside the v1.0 roadmap
 * (spec §9, U7). One stamp wraps the whole view, header included, per the
 * rendered honesty test.
 */
</script>

<template>
  <section class="view" data-testid="view-library">
    <MockStamp label="planned · post-1.0">
      <header class="head">
        <h1 class="na-h1">Library</h1>
        <p class="sub">
          Material attached to a subject would open automatically when its session starts.
        </p>
      </header>

      <div class="table-head">
        <span class="na-kicker col col-name">NAME</span>
        <span class="na-kicker col col-subject">SUBJECT</span>
        <span class="na-kicker col col-type">TYPE</span>
        <span class="na-kicker col col-opens">OPENS WITH</span>
      </div>
      <div v-for="l in exampleLibraryRows" :key="l.name" class="row">
        <span class="col col-name row-name">{{ l.name }}</span>
        <span class="col col-subject row-subject">{{ l.subject }}</span>
        <span class="col col-type"><span class="type-chip">{{ l.type }}</span></span>
        <span class="col col-opens row-opens">{{ l.opens }}</span>
      </div>
    </MockStamp>
  </section>
</template>

<style scoped>
.view {
  padding: 30px 36px 60px;
  overflow-y: auto;
  height: 100%;
}

.head {
  border-bottom: 2px solid var(--na-ink);
  padding-bottom: 14px;
  margin-bottom: 22px;
}

.sub {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--na-faint);
}

.table-head {
  display: flex;
  border-bottom: 2px solid var(--na-ink);
  padding-bottom: 8px;
}

.table-head .col {
  font-size: 9px;
  color: var(--na-faint);
}

.col {
  min-width: 0;
}

.col-name {
  flex: 3;
}

.col-subject {
  flex: 2;
}

.col-type,
.col-opens {
  flex: 1;
}

.row {
  display: flex;
  align-items: center;
  border-top: 1px solid var(--na-rule);
  padding: 10px 0;
}

.row-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
}

.row-subject {
  font-size: 12.5px;
}

.type-chip {
  padding: 2px 7px;
  background: var(--na-surface);
  font-size: 10.5px;
}

.row-opens {
  font-size: 12px;
  color: var(--na-faint);
}
</style>
