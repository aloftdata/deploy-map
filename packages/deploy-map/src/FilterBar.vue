<script setup lang="ts">
import { useId } from 'vue'
import {
  isRestricting,
  rangeOf,
  selectedOptions,
  type CategoricalFilter,
  type Filter,
  type FilterState,
  type RangeFilter,
} from './filters'
import { own, type ValueLabels } from './table'

const props = defineProps<{
  filters: Filter[]
  /** Selected options or range per filter id. */
  modelValue: FilterState
  /** Text shown for the options; the state keeps the data's values. */
  valueLabels?: ValueLabels
}>()
const emit = defineEmits<{ 'update:modelValue': [state: FilterState] }>()

// Element ids must be unique on the host page, also with several widgets on it.
const uid = useId()

/** CSS anchor name tying a filter's popover to its button. */
function anchor(filter: Filter) {
  return `--${uid}-${filter.id}`.replace(/[^\w-]/g, '-')
}

function toggle(filter: CategoricalFilter, option: string, checked: boolean) {
  const selected = new Set(selectedOptions(filter, props.modelValue))
  if (checked) selected.add(option)
  else selected.delete(option)
  // Keep the options' own order, so the same selection always gives the same state.
  const ordered = filter.options.filter((candidate) => selected.has(candidate))
  emit('update:modelValue', { ...props.modelValue, [filter.id]: ordered })
}

const ENDS = [
  { end: 'from', label: 'From', bound: 'min' },
  { end: 'to', label: 'To', bound: 'max' },
] as const

/** Sets one end of a range from its input; an emptied input opens that side again. */
function setEnd(filter: RangeFilter, end: 'from' | 'to', input: HTMLInputElement) {
  const range = { ...rangeOf(filter, props.modelValue) }
  if (input.value === '') delete range[end]
  else range[end] = filter.kind === 'numeric' ? input.valueAsNumber : input.value
  emit('update:modelValue', { ...props.modelValue, [filter.id]: range })
}

/** What a restricting filter shows on its button: "2/5", "from 100", "to 500", "100 - 500". */
function badge(filter: Filter) {
  if (filter.kind === 'categorical') {
    return `${selectedOptions(filter, props.modelValue).length}/${filter.options.length}`
  }
  const { from, to } = rangeOf(filter, props.modelValue)
  if (from === undefined) return `to ${to}`
  return to === undefined ? `from ${from}` : `${from} - ${to}`
}
</script>

<template>
  <div class="deploy-map__filters">
    <template v-for="filter in filters" :key="filter.id">
      <!-- Native popover: opens, closes on outside click and Escape, with no script. -->
      <button
        type="button"
        class="deploy-map__filter-button btn btn-sm btn-outline-secondary"
        :popovertarget="`${uid}-${filter.id}`"
        :style="{ anchorName: anchor(filter) }"
      >
        {{ filter.label }}
        <span v-if="isRestricting(filter, modelValue)" class="badge text-bg-secondary">
          {{ badge(filter) }}
        </span>
      </button>
      <div
        :id="`${uid}-${filter.id}`"
        popover
        class="deploy-map__popover border rounded shadow-sm p-2 bg-body text-body"
        :style="{ positionAnchor: anchor(filter) }"
      >
        <fieldset v-if="filter.kind === 'categorical'">
          <legend class="visually-hidden">{{ filter.label }}</legend>
          <div v-for="(option, index) in filter.options" :key="option" class="form-check">
            <input
              :id="`${uid}-${filter.id}-${index}`"
              class="form-check-input"
              type="checkbox"
              :checked="selectedOptions(filter, modelValue).includes(option)"
              @change="toggle(filter, option, ($event.target as HTMLInputElement).checked)"
            />
            <label class="form-check-label" :for="`${uid}-${filter.id}-${index}`">
              {{ own(own(valueLabels, filter.property), option) ?? option }}
            </label>
          </div>
        </fieldset>
        <fieldset v-else>
          <legend class="visually-hidden">{{ filter.label }}</legend>
          <div v-for="{ end, label, bound } in ENDS" :key="end" class="mb-2">
            <label class="form-label mb-1" :for="`${uid}-${filter.id}-${end}`">{{ label }}</label>
            <!-- ponytail: a year-only bound from a link ("2020") filters but leaves the
                 date input blank; the badge on the button still shows it. -->
            <input
              :id="`${uid}-${filter.id}-${end}`"
              class="form-control form-control-sm"
              :type="filter.kind === 'date' ? 'date' : 'number'"
              step="any"
              :placeholder="filter[bound]?.toString()"
              :value="rangeOf(filter, modelValue)[end] ?? ''"
              @change="setEnd(filter, end, $event.target as HTMLInputElement)"
            />
          </div>
          <button
            type="button"
            class="btn btn-sm btn-outline-secondary"
            :disabled="!isRestricting(filter, modelValue)"
            @click="emit('update:modelValue', { ...modelValue, [filter.id]: {} })"
          >
            Clear
          </button>
        </fieldset>
      </div>
    </template>
  </div>
</template>

<style>
.deploy-map__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
/* A small caret: the button opens a list. */
.deploy-map__filter-button::after {
  content: '';
  display: inline-block;
  margin-left: 0.35em;
  vertical-align: 0.15em;
  border: 0.3em solid transparent;
  border-top-color: currentColor;
  border-bottom: 0;
}
/* Placed under its button with CSS anchor positioning; the anchor names are
   set inline, one per filter. */
.deploy-map__popover {
  position: fixed;
  inset: auto;
  top: anchor(bottom);
  left: anchor(left);
  margin: 0.25rem 0 0;
  min-width: 10rem;
}
</style>
