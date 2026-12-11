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

type End = 'from' | 'to'

/** The fields of a range filter: one for a single value, else a from and a to. */
function fields(filter: RangeFilter): { end: End; label: string; placeholder?: string }[] {
  const year = filter.precision === 'year' ? 'YYYY' : undefined
  if (filter.input === 'value') {
    const scale = filter.min === undefined ? undefined : `${filter.min} - ${filter.max}`
    return [{ end: 'from', label: filter.label, placeholder: year ?? scale }]
  }
  return [
    { end: 'from', label: 'From', placeholder: year ?? filter.min?.toString() },
    { end: 'to', label: 'To', placeholder: year ?? filter.max?.toString() },
  ]
}

/**
 * Sets a range end from its field; an emptied field opens that side again.
 * The field of a single value sets both ends. A year must have four digits:
 * anything else counts as empty.
 */
function setEnd(filter: RangeFilter, end: End, input: HTMLInputElement) {
  const filled = filter.precision === 'year' ? /^\d{4}$/.test(input.value) : input.value !== ''
  const range = { ...rangeOf(filter, props.modelValue) }
  for (const each of filter.input === 'value' ? (['from', 'to'] as const) : [end]) {
    if (!filled) delete range[each]
    else range[each] = filter.kind === 'numeric' ? input.valueAsNumber : input.value
  }
  emit('update:modelValue', { ...props.modelValue, [filter.id]: range })
}

/** What a restricting filter shows on its button: "2/5", "2020", "from 100", "to 500", "100 - 500". */
function badge(filter: Filter) {
  if (filter.kind === 'categorical') {
    return `${selectedOptions(filter, props.modelValue).length}/${filter.options.length}`
  }
  const { from, to } = rangeOf(filter, props.modelValue)
  if (from === to) return String(from)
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
          <div v-for="{ end, label, placeholder } in fields(filter)" :key="end" class="mb-2">
            <!-- A single field needs no visible label: the button above it names it. -->
            <label
              class="form-label mb-1"
              :class="{ 'visually-hidden': filter.input === 'value' }"
              :for="`${uid}-${filter.id}-${end}`"
            >
              {{ label }}
            </label>
            <!-- ponytail: a bound from a link in another precision ("2020" for a day
                 field, "2020-05-01" for a year field) filters but leaves the field
                 blank; the badge on the button still shows it. -->
            <input
              :id="`${uid}-${filter.id}-${end}`"
              class="form-control form-control-sm"
              :type="filter.kind === 'date' && filter.precision !== 'year' ? 'date' : 'number'"
              :step="filter.kind === 'date' ? 1 : 'any'"
              :placeholder="placeholder"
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
