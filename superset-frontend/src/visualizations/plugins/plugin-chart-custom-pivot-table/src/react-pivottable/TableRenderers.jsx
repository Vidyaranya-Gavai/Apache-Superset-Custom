/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { Component } from 'react';
import { t } from '@superset-ui/core';
import PropTypes from 'prop-types';
import { PivotData, flatKey } from './utilities';
import { Styles } from './Styles';

const parseLabel = value => {
  if (typeof value === 'string') {
    if (value === 'metric') return t('metric');
    return value;
  }
  if (typeof value === 'number') {
    return value;
  }
  return String(value);
};

function displayHeaderCell(
  needToggle,
  ArrowIcon,
  onArrowClick,
  value,
  namesMapping,
) {
  const name = namesMapping[value] || value;
  return needToggle ? (
    <span className="toggle-wrapper">
      <span
        role="button"
        tabIndex="0"
        className="toggle"
        onClick={onArrowClick}
      >
        {ArrowIcon}
      </span>
      <span className="toggle-val">{parseLabel(name)}</span>
    </span>
  ) : (
    parseLabel(name)
  );
}

export class TableRenderer extends Component {
  constructor(props) {
    super(props);

    // We need state to record which entries are collapsed and which aren't.
    // This is an object with flat-keys indicating if the corresponding rows
    // should be collapsed.
    // cumulativeSelections: tracks the selected column value for each colKey's cumulative column
    this.state = {
      collapsedRows: {},
      collapsedCols: {},
      cumulativeSelections: {}, // { flatColKey: selectedColumnValue }
      cumulativeNames: {}, // { cumulativeKey: customName }
      editingCumulativeHeader: null, // cumulativeKey currently being edited
    };

    this.clickHeaderHandler = this.clickHeaderHandler.bind(this);
    this.clickHandler = this.clickHandler.bind(this);
    this.handleCumulativeChange = this.handleCumulativeChange.bind(this);
    this.handleCumulativeNameChange =
      this.handleCumulativeNameChange.bind(this);
    this.handleCumulativeHeaderClick =
      this.handleCumulativeHeaderClick.bind(this);
    this.handleCumulativeNameKeyDown =
      this.handleCumulativeNameKeyDown.bind(this);

    // Initialize cumulative names from props
    try {
      const savedNames = props.tableOptions?.cumulativeColumnNames || '{}';
      this.state.cumulativeNames = JSON.parse(savedNames);
    } catch (e) {
      // If parsing fails, keep empty object
      this.state.cumulativeNames = {};
    }
  }

  componentDidMount() {
    // Try to load cumulative names from localStorage as fallback
    if (
      this.props.tableOptions?.chartId &&
      Object.keys(this.state.cumulativeNames).length === 0
    ) {
      try {
        const savedNames = localStorage.getItem(
          `cumulativeNames_${this.props.tableOptions.chartId}`,
        );
        if (savedNames) {
          this.setState({ cumulativeNames: JSON.parse(savedNames) });
        }
      } catch (e) {
        // Ignore localStorage errors
      }
    }
  }

  componentDidUpdate(prevProps, prevState) {
    // Save cumulative names to localStorage when they change
    // This provides persistence even without form data update
    if (
      JSON.stringify(prevState.cumulativeNames) !==
      JSON.stringify(this.state.cumulativeNames)
    ) {
      const namesJson = JSON.stringify(this.state.cumulativeNames);
      // Store in localStorage for the current chart
      if (this.props.tableOptions?.chartId) {
        localStorage.setItem(
          `cumulativeNames_${this.props.tableOptions.chartId}`,
          namesJson,
        );
      }
      // Also log to console so user can copy if needed
      /* eslint-disable no-console */
      console.log('Cumulative column names updated:', namesJson);
      console.log(
        'To persist, add this to "Cumulative column names (JSON)" in chart settings:',
      );
      console.log(namesJson);
      /* eslint-enable no-console */
    }
  }

  getBasePivotSettings() {
    // One-time extraction of pivot settings that we'll use throughout the render.

    const { props } = this;
    const colAttrs = props.cols;
    const rowAttrs = props.rows;

    const tableOptions = {
      rowTotals: true,
      colTotals: true,
      ...props.tableOptions,
    };
    const rowTotals = tableOptions.rowTotals || colAttrs.length === 0;
    const colTotals = tableOptions.colTotals || rowAttrs.length === 0;

    const namesMapping = props.namesMapping || {};
    const subtotalOptions = {
      arrowCollapsed: '\u25B2',
      arrowExpanded: '\u25BC',
      ...props.subtotalOptions,
    };

    const colSubtotalDisplay = {
      displayOnTop: false,
      enabled: tableOptions.colSubTotals,
      hideOnExpand: false,
      ...subtotalOptions.colSubtotalDisplay,
    };

    const rowSubtotalDisplay = {
      displayOnTop: false,
      enabled: tableOptions.rowSubTotals,
      hideOnExpand: false,
      ...subtotalOptions.rowSubtotalDisplay,
    };

    const pivotData = new PivotData(props, {
      rowEnabled: rowSubtotalDisplay.enabled,
      colEnabled: colSubtotalDisplay.enabled,
      rowPartialOnTop: rowSubtotalDisplay.displayOnTop,
      colPartialOnTop: colSubtotalDisplay.displayOnTop,
      rowSubtotalLevels: rowSubtotalDisplay.levels || [],
    });
    const rowKeys = pivotData.getRowKeys();
    const colKeys = pivotData.getColKeys();

    // Also pre-calculate all the callbacks for cells, etc... This is nice to have to
    // avoid re-calculations of the call-backs on cell expansions, etc...
    const cellCallbacks = {};
    const rowTotalCallbacks = {};
    const colTotalCallbacks = {};
    let grandTotalCallback = null;
    if (tableOptions.clickCallback) {
      rowKeys.forEach(rowKey => {
        const flatRowKey = flatKey(rowKey);
        if (!(flatRowKey in cellCallbacks)) {
          cellCallbacks[flatRowKey] = {};
        }
        colKeys.forEach(colKey => {
          cellCallbacks[flatRowKey][flatKey(colKey)] = this.clickHandler(
            pivotData,
            rowKey,
            colKey,
          );
        });
      });

      // Add in totals as well.
      if (rowTotals) {
        rowKeys.forEach(rowKey => {
          rowTotalCallbacks[flatKey(rowKey)] = this.clickHandler(
            pivotData,
            rowKey,
            [],
          );
        });
      }
      if (colTotals) {
        colKeys.forEach(colKey => {
          colTotalCallbacks[flatKey(colKey)] = this.clickHandler(
            pivotData,
            [],
            colKey,
          );
        });
      }
      if (rowTotals && colTotals) {
        grandTotalCallback = this.clickHandler(pivotData, [], []);
      }
    }

    return {
      pivotData,
      colAttrs,
      rowAttrs,
      colKeys,
      rowKeys,
      rowTotals,
      colTotals,
      arrowCollapsed: subtotalOptions.arrowCollapsed,
      arrowExpanded: subtotalOptions.arrowExpanded,
      colSubtotalDisplay,
      rowSubtotalDisplay,
      cellCallbacks,
      rowTotalCallbacks,
      colTotalCallbacks,
      grandTotalCallback,
      namesMapping,
    };
  }

  clickHandler(pivotData, rowValues, colValues) {
    const colAttrs = this.props.cols;
    const rowAttrs = this.props.rows;
    const value = pivotData.getAggregator(rowValues, colValues).value();
    const filters = {};
    const colLimit = Math.min(colAttrs.length, colValues.length);
    for (let i = 0; i < colLimit; i += 1) {
      const attr = colAttrs[i];
      if (colValues[i] !== null) {
        filters[attr] = colValues[i];
      }
    }
    const rowLimit = Math.min(rowAttrs.length, rowValues.length);
    for (let i = 0; i < rowLimit; i += 1) {
      const attr = rowAttrs[i];
      if (rowValues[i] !== null) {
        filters[attr] = rowValues[i];
      }
    }
    return e =>
      this.props.tableOptions.clickCallback(e, value, filters, pivotData);
  }

  handleCumulativeChange(flatColKey, selectedValue) {
    this.setState(prevState => ({
      cumulativeSelections: {
        ...prevState.cumulativeSelections,
        [flatColKey]: selectedValue,
      },
    }));
  }

  handleCumulativeHeaderClick(cumulativeKey) {
    // Initialize with default value if not set
    this.setState(prevState => {
      const currentName = prevState.cumulativeNames[cumulativeKey];
      if (!currentName) {
        return {
          editingCumulativeHeader: cumulativeKey,
          cumulativeNames: {
            ...prevState.cumulativeNames,
            [cumulativeKey]: 'Cumulative',
          },
        };
      }
      return { editingCumulativeHeader: cumulativeKey };
    });
  }

  handleCumulativeNameChange(cumulativeKey, newName) {
    this.setState(prevState => ({
      cumulativeNames: {
        ...prevState.cumulativeNames,
        [cumulativeKey]: newName,
      },
    }));
  }

  handleCumulativeNameBlur() {
    this.setState({ editingCumulativeHeader: null });
  }

  handleCumulativeNameKeyDown(e, cumulativeKey) {
    if (e.key === 'Enter') {
      this.setState({ editingCumulativeHeader: null });
    } else if (e.key === 'Escape') {
      // Revert to default name
      this.setState(prevState => {
        const newNames = { ...prevState.cumulativeNames };
        delete newNames[cumulativeKey];
        return {
          cumulativeNames: newNames,
          editingCumulativeHeader: null,
        };
      });
    }
  }

  // Extract ordered column values from colKeys
  // Returns month values when colAttrs has 'Metric' + actual column attribute (e.g., month_year)
  // Or returns column values when colAttrs has just one attribute
  extractColumnValues(colKeys, colAttrs, forMetric = null) {
    // Case 1: Multiple metrics (colAttrs = ['Metric', 'month_year'])
    // Extract month values for a specific metric
    if (colAttrs.length === 2 && colAttrs[0] === 'Metric') {
      const columnValues = [];
      const seen = new Set();

      colKeys.forEach(colKey => {
        if (colKey.length >= 2) {
          const metricName = colKey[0];
          const monthValue = colKey[1];

          // If forMetric is specified, only extract values for that metric
          if (forMetric === null || metricName === forMetric) {
            if (!seen.has(monthValue)) {
              seen.add(monthValue);
              columnValues.push(monthValue);
            }
          }
        }
      });

      return columnValues;
    }

    // Case 2: Single column attribute (colAttrs = ['month_year'])
    if (colAttrs.length === 1) {
      const columnValues = [];
      const seen = new Set();

      colKeys.forEach(colKey => {
        if (colKey.length > 0) {
          const value = colKey[0];
          if (!seen.has(value)) {
            seen.add(value);
            columnValues.push(value);
          }
        }
      });

      return columnValues;
    }

    // Case 3: More complex structure - not supported
    return [];
  }

  // Get unique metrics from colKeys
  getMetrics(colKeys, colAttrs) {
    if (colAttrs.length === 2 && colAttrs[0] === 'Metric') {
      const metrics = [];
      const seen = new Set();

      colKeys.forEach(colKey => {
        if (colKey.length >= 1) {
          const metricName = colKey[0];
          if (!seen.has(metricName)) {
            seen.add(metricName);
            metrics.push(metricName);
          }
        }
      });

      return metrics;
    }
    return [];
  }

  // Calculate cumulative sum from first column to selected column
  calculateCumulative(
    rowKey,
    metricName,
    selectedColumnValue,
    columnValues,
    pivotData,
    colAttrs,
  ) {
    // Find the index of the selected column value
    const selectedIndex = columnValues.indexOf(selectedColumnValue);
    if (selectedIndex === -1) {
      return 0;
    }

    // Sum all values from first column to selected column
    let sum = 0;
    for (let i = 0; i <= selectedIndex; i += 1) {
      let targetColKey;

      // Handle different colKey structures
      if (colAttrs.length === 2 && colAttrs[0] === 'Metric') {
        // Multiple metrics case: colKey = [metricName, monthValue]
        targetColKey = [metricName, columnValues[i]];
      } else if (colAttrs.length === 1) {
        // Single column attribute case: colKey = [columnValue]
        targetColKey = [columnValues[i]];
      } else {
        continue;
      }

      const agg = pivotData.getAggregator(rowKey, targetColKey);
      const value = agg.value();
      if (typeof value === 'number' && !Number.isNaN(value)) {
        sum += value;
      }
    }

    return sum;
  }

  clickHeaderHandler(
    pivotData,
    values,
    attrs,
    attrIdx,
    callback,
    isSubtotal = false,
    isGrandTotal = false,
  ) {
    const filters = {};
    for (let i = 0; i <= attrIdx; i += 1) {
      const attr = attrs[i];
      filters[attr] = values[i];
    }
    return e =>
      callback(
        e,
        values[attrIdx],
        filters,
        pivotData,
        isSubtotal,
        isGrandTotal,
      );
  }

  collapseAttr(rowOrCol, attrIdx, allKeys) {
    return e => {
      // Collapse an entire attribute.
      e.stopPropagation();
      const keyLen = attrIdx + 1;
      const collapsed = allKeys.filter(k => k.length === keyLen).map(flatKey);

      const updates = {};
      collapsed.forEach(k => {
        updates[k] = true;
      });

      if (rowOrCol) {
        this.setState(state => ({
          collapsedRows: { ...state.collapsedRows, ...updates },
        }));
      } else {
        this.setState(state => ({
          collapsedCols: { ...state.collapsedCols, ...updates },
        }));
      }
    };
  }

  expandAttr(rowOrCol, attrIdx, allKeys) {
    return e => {
      // Expand an entire attribute. This implicitly implies expanding all of the
      // parents as well. It's a bit inefficient but ah well...
      e.stopPropagation();
      const updates = {};
      allKeys.forEach(k => {
        for (let i = 0; i <= attrIdx; i += 1) {
          updates[flatKey(k.slice(0, i + 1))] = false;
        }
      });

      if (rowOrCol) {
        this.setState(state => ({
          collapsedRows: { ...state.collapsedRows, ...updates },
        }));
      } else {
        this.setState(state => ({
          collapsedCols: { ...state.collapsedCols, ...updates },
        }));
      }
    };
  }

  toggleRowKey(flatRowKey) {
    return e => {
      e.stopPropagation();
      this.setState(state => ({
        collapsedRows: {
          ...state.collapsedRows,
          [flatRowKey]: !state.collapsedRows[flatRowKey],
        },
      }));
    };
  }

  toggleColKey(flatColKey) {
    return e => {
      e.stopPropagation();
      this.setState(state => ({
        collapsedCols: {
          ...state.collapsedCols,
          [flatColKey]: !state.collapsedCols[flatColKey],
        },
      }));
    };
  }

  calcAttrSpans(attrArr, numAttrs) {
    // Given an array of attribute values (i.e. each element is another array with
    // the value at every level), compute the spans for every attribute value at
    // every level. The return value is a nested array of the same shape. It has
    // -1's for repeated values and the span number otherwise.

    const spans = [];
    // Index of the last new value
    const li = Array(numAttrs).map(() => 0);
    let lv = Array(numAttrs).map(() => null);
    for (let i = 0; i < attrArr.length; i += 1) {
      // Keep increasing span values as long as the last keys are the same. For
      // the rest, record spans of 1. Update the indices too.
      const cv = attrArr[i];
      const ent = [];
      let depth = 0;
      const limit = Math.min(lv.length, cv.length);
      while (depth < limit && lv[depth] === cv[depth]) {
        ent.push(-1);
        spans[li[depth]][depth] += 1;
        depth += 1;
      }
      while (depth < cv.length) {
        li[depth] = i;
        ent.push(1);
        depth += 1;
      }
      spans.push(ent);
      lv = cv;
    }
    return spans;
  }

  renderColHeaderRow(attrName, attrIdx, pivotSettings) {
    // Render a single row in the column header at the top of the pivot table.

    const {
      rowAttrs,
      colAttrs,
      colKeys,
      visibleColKeys,
      colAttrSpans,
      rowTotals,
      arrowExpanded,
      arrowCollapsed,
      colSubtotalDisplay,
      maxColVisible,
      pivotData,
      namesMapping,
    } = pivotSettings;
    const {
      highlightHeaderCellsOnHover,
      omittedHighlightHeaderGroups = [],
      highlightedHeaderCells,
      dateFormatters,
    } = this.props.tableOptions;

    // Re-evaluate usage of attrIdx: it is used in multiple places within this function.
    // So the previous lint error was a false positive.
    const showCumulativeColumns =
      this.props.tableOptions?.showCumulativeColumns === true;

    const spaceCell =
      attrIdx === 0 && rowAttrs.length !== 0 ? (
        <th
          key="padding"
          colSpan={rowAttrs.length}
          rowSpan={colAttrs.length}
          aria-hidden="true"
        />
      ) : null;

    const needToggle =
      colSubtotalDisplay.enabled && attrIdx !== colAttrs.length - 1;
    let arrowClickHandle = null;
    let subArrow = null;
    if (needToggle) {
      arrowClickHandle =
        attrIdx + 1 < maxColVisible
          ? this.collapseAttr(false, attrIdx, colKeys)
          : this.expandAttr(false, attrIdx, colKeys);
      subArrow = attrIdx + 1 < maxColVisible ? arrowExpanded : arrowCollapsed;
    }
    const attrNameCell = (
      <th key="label" className="pvtAxisLabel">
        {displayHeaderCell(
          needToggle,
          subArrow,
          arrowClickHandle,
          attrName,
          namesMapping,
        )}
      </th>
    );

    const attrValueCells = [];
    const rowIncrSpan = rowAttrs.length !== 0 ? 1 : 0;
    const metrics = this.getMetrics(colKeys, colAttrs);

    // Iterate through columns. Jump over duplicate values.
    let i = 0;
    while (i < visibleColKeys.length) {
      let handleContextMenu;
      const colKey = visibleColKeys[i];
      const colSpan = attrIdx < colKey.length ? colAttrSpans[i][attrIdx] : 1;
      let colLabelClass = 'pvtColLabel';
      if (attrIdx < colKey.length) {
        if (!omittedHighlightHeaderGroups.includes(colAttrs[attrIdx])) {
          if (highlightHeaderCellsOnHover) {
            colLabelClass += ' hoverable';
          }
          handleContextMenu = e =>
            this.props.onContextMenu(e, colKey, undefined, {
              [attrName]: colKey[attrIdx],
            });
        }
        if (
          highlightedHeaderCells &&
          Array.isArray(highlightedHeaderCells[colAttrs[attrIdx]]) &&
          highlightedHeaderCells[colAttrs[attrIdx]].includes(colKey[attrIdx])
        ) {
          colLabelClass += ' active';
        }

        const rowSpan = 1 + (attrIdx === colAttrs.length - 1 ? rowIncrSpan : 0);
        const flatColKey = flatKey(colKey.slice(0, attrIdx + 1));
        const onArrowClick = needToggle ? this.toggleColKey(flatColKey) : null;

        const headerCellFormattedValue =
          dateFormatters &&
          dateFormatters[attrName] &&
          typeof dateFormatters[attrName] === 'function'
            ? dateFormatters[attrName](colKey[attrIdx])
            : colKey[attrIdx];
        attrValueCells.push(
          <th
            className={colLabelClass}
            key={`colKey-${flatColKey}`}
            colSpan={colSpan}
            rowSpan={rowSpan}
            role="columnheader button"
            onClick={this.clickHeaderHandler(
              pivotData,
              colKey,
              this.props.cols,
              attrIdx,
              this.props.tableOptions.clickColumnHeaderCallback,
            )}
            onContextMenu={handleContextMenu}
          >
            {displayHeaderCell(
              needToggle,
              this.state.collapsedCols[flatColKey]
                ? arrowCollapsed
                : arrowExpanded,
              onArrowClick,
              headerCellFormattedValue,
              namesMapping,
            )}
          </th>,
        );
      } else if (attrIdx === colKey.length) {
        const rowSpan = colAttrs.length - colKey.length + rowIncrSpan;
        attrValueCells.push(
          <th
            className={`${colLabelClass} pvtSubtotalLabel`}
            key={`colKeyBuffer-${flatKey(colKey)}`}
            colSpan={colSpan}
            rowSpan={rowSpan}
            role="columnheader button"
            onClick={this.clickHeaderHandler(
              pivotData,
              colKey,
              this.props.cols,
              attrIdx,
              this.props.tableOptions.clickColumnHeaderCallback,
              true,
            )}
          >
            {t('Subtotal')}
          </th>,
        );
      }

      // Check if we should add a cumulative column after this metric's columns
      if (
        metrics.length > 0 &&
        attrIdx === 0 &&
        i + colSpan < visibleColKeys.length
      ) {
        const currentMetric = colKey[0];
        const nextColKey = visibleColKeys[i + colSpan];
        const nextMetric = nextColKey[0];

        // If the next column is a different metric, insert cumulative column here
        if (showCumulativeColumns && currentMetric !== nextMetric) {
          const columnValues = this.extractColumnValues(
            colKeys,
            colAttrs,
            currentMetric,
          );

          if (columnValues.length > 0) {
            const cumulativeKey = `cumulative_${currentMetric}`;
            const selectedValue =
              this.state.cumulativeSelections[cumulativeKey] ||
              columnValues[columnValues.length - 1];
            const rowSpan = colAttrs.length + rowIncrSpan;

            attrValueCells.push(
              <th
                className="pvtColLabel pvtCumulativeHeader"
                key={`cumulativeHeader-${currentMetric}`}
                colSpan={1}
                rowSpan={rowSpan}
                role="columnheader"
                style={{
                  /* eslint-disable-next-line theme-colors/no-literal-colors */
                  backgroundColor: '#f0f0f0',
                  fontWeight: 'bold',
                  minWidth: '150px',
                  width: '150px',
                }}
              >
                <div>
                  {this.state.editingCumulativeHeader === cumulativeKey ? (
                    <input
                      type="text"
                      value={
                        this.state.cumulativeNames[cumulativeKey] ||
                        t('Cumulative')
                      }
                      onChange={e =>
                        this.handleCumulativeNameChange(
                          cumulativeKey,
                          e.target.value,
                        )
                      }
                      onBlur={this.handleCumulativeNameBlur}
                      onKeyDown={e =>
                        this.handleCumulativeNameKeyDown(e, cumulativeKey)
                      }
                      /* eslint-disable-next-line jsx-a11y/no-autofocus */
                      autoFocus
                      style={{
                        fontSize: '13px',
                        fontWeight: 'bold',
                        width: '100%',
                        /* eslint-disable-next-line theme-colors/no-literal-colors */
                        border: '1px solid #ccc',
                        padding: '2px',
                      }}
                    />
                  ) : (
                    <span
                      onClick={() =>
                        this.handleCumulativeHeaderClick(cumulativeKey)
                      }
                      onKeyPress={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          this.handleCumulativeHeaderClick(cumulativeKey);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      style={{
                        cursor: 'pointer',
                        textDecoration: 'underline dotted',
                      }}
                      title={t('Click to rename')}
                    >
                      {this.state.cumulativeNames[cumulativeKey] ||
                        t('Cumulative')}
                    </span>
                  )}
                  <br />
                  <select
                    value={selectedValue}
                    onChange={e =>
                      this.handleCumulativeChange(cumulativeKey, e.target.value)
                    }
                    style={{
                      fontSize: '11px',
                      marginTop: '4px',
                      width: '95%',
                      maxWidth: '140px',
                    }}
                  >
                    {columnValues.map(value => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </div>
              </th>,
            );
          }
        }
      }

      // The next colSpan columns will have the same value anyway...
      i += colSpan;
    }

    // Add cumulative column for the last metric
    if (
      showCumulativeColumns &&
      metrics.length > 0 &&
      attrIdx === 0 &&
      visibleColKeys.length > 0
    ) {
      const lastColKey = visibleColKeys[visibleColKeys.length - 1];
      const lastMetric = lastColKey[0];
      const columnValues = this.extractColumnValues(
        colKeys,
        colAttrs,
        lastMetric,
      );

      if (columnValues.length > 0) {
        const cumulativeKey = `cumulative_${lastMetric}`;
        const selectedValue =
          this.state.cumulativeSelections[cumulativeKey] ||
          columnValues[columnValues.length - 1];
        const rowSpan = colAttrs.length + rowIncrSpan;

        attrValueCells.push(
          <th
            className="pvtColLabel pvtCumulativeHeader"
            key={`cumulativeHeader-${lastMetric}`}
            colSpan={1}
            rowSpan={rowSpan}
            role="columnheader"
            style={{
              /* eslint-disable-next-line theme-colors/no-literal-colors */
              backgroundColor: '#f0f0f0',
              fontWeight: 'bold',
              minWidth: '150px',
              width: '150px',
            }}
          >
            <div>
              {this.state.editingCumulativeHeader === cumulativeKey ? (
                <input
                  type="text"
                  value={
                    this.state.cumulativeNames[cumulativeKey] || t('Cumulative')
                  }
                  onChange={e =>
                    this.handleCumulativeNameChange(
                      cumulativeKey,
                      e.target.value,
                    )
                  }
                  onBlur={this.handleCumulativeNameBlur}
                  onKeyDown={e =>
                    this.handleCumulativeNameKeyDown(e, cumulativeKey)
                  }
                  /* eslint-disable-next-line jsx-a11y/no-autofocus */
                  autoFocus
                  style={{
                    fontSize: '13px',
                    fontWeight: 'bold',
                    width: '100%',
                    /* eslint-disable-next-line theme-colors/no-literal-colors */
                    border: '1px solid #ccc',
                    padding: '2px',
                  }}
                />
              ) : (
                <span
                  onClick={() =>
                    this.handleCumulativeHeaderClick(cumulativeKey)
                  }
                  onKeyPress={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      this.handleCumulativeHeaderClick(cumulativeKey);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  style={{
                    cursor: 'pointer',
                    textDecoration: 'underline dotted',
                  }}
                  title={t('Click to rename')}
                >
                  {this.state.cumulativeNames[cumulativeKey] || t('Cumulative')}
                </span>
              )}
              <br />
              <select
                value={selectedValue}
                onChange={e =>
                  this.handleCumulativeChange(cumulativeKey, e.target.value)
                }
                style={{
                  fontSize: '11px',
                  marginTop: '4px',
                  width: '95%',
                  maxWidth: '140px',
                }}
              >
                {columnValues.map(value => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          </th>,
        );
      }
    }

    // Handle single column attribute case (no metrics)
    if (
      showCumulativeColumns &&
      colAttrs.length === 1 &&
      attrIdx === 0 &&
      visibleColKeys.length > 0
    ) {
      const columnValues = this.extractColumnValues(colKeys, colAttrs);

      if (columnValues.length > 0) {
        const cumulativeKey = 'cumulative';
        const selectedValue =
          this.state.cumulativeSelections[cumulativeKey] ||
          columnValues[columnValues.length - 1];

        const cumulativeSum = this.calculateCumulative(
          [], // Empty rowKey for totals
          null,
          selectedValue,
          columnValues,
          pivotData,
          colAttrs,
        );

        // Use the aggregator's format function for consistent formatting
        const dummyAgg = pivotData.getAggregator([], [columnValues[0]]);

        // Check if this is a subtotal row
        // const isSubtotalRowForCumulative = rowAttrs.length < colAttrs.length;

        // Format the cumulative sum - handle large numbers properly
        let formattedValue;
        try {
          // Try to use the aggregator's formatter
          formattedValue = dummyAgg.format(cumulativeSum);
          // If result contains scientific notation, format manually
          if (formattedValue.includes('e+') || formattedValue.includes('e-')) {
            formattedValue = cumulativeSum.toLocaleString('en-US', {
              maximumFractionDigits: 2,
              minimumFractionDigits: 0,
            });
          }
        } catch (e) {
          formattedValue = cumulativeSum.toLocaleString('en-US', {
            maximumFractionDigits: 2,
            minimumFractionDigits: 0,
          });
        }

        attrValueCells.push(
          <th
            className="pvtColLabel pvtCumulativeHeader"
            key="cumulativeHeader"
            colSpan={1}
            rowSpan={colAttrs.length + rowIncrSpan}
            role="columnheader"
            style={{
              /* eslint-disable-next-line theme-colors/no-literal-colors */
              backgroundColor: '#f0f0f0',
              fontWeight: 'bold',
              minWidth: '150px',
              width: '150px',
            }}
          >
            <div>
              {this.state.editingCumulativeHeader === cumulativeKey ? (
                <input
                  type="text"
                  value={
                    this.state.cumulativeNames[cumulativeKey] || t('Cumulative')
                  }
                  onChange={e =>
                    this.handleCumulativeNameChange(
                      cumulativeKey,
                      e.target.value,
                    )
                  }
                  onBlur={this.handleCumulativeNameBlur}
                  onKeyDown={e =>
                    this.handleCumulativeNameKeyDown(e, cumulativeKey)
                  }
                  /* eslint-disable-next-line jsx-a11y/no-autofocus */
                  autoFocus
                  style={{
                    fontSize: '13px',
                    fontWeight: 'bold',
                    width: '100%',
                    /* eslint-disable-next-line theme-colors/no-literal-colors */
                    border: '1px solid #ccc',
                    padding: '2px',
                  }}
                />
              ) : (
                <span
                  onClick={() =>
                    this.handleCumulativeHeaderClick(cumulativeKey)
                  }
                  onKeyPress={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      this.handleCumulativeHeaderClick(cumulativeKey);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  style={{
                    cursor: 'pointer',
                    textDecoration: 'underline dotted',
                  }}
                  title={t('Click to rename')}
                >
                  {this.state.cumulativeNames[cumulativeKey] || t('Cumulative')}
                </span>
              )}
              <br />
              <select
                value={selectedValue}
                onChange={e =>
                  this.handleCumulativeChange(cumulativeKey, e.target.value)
                }
                style={{
                  fontSize: '11px',
                  marginTop: '4px',
                  width: '95%',
                  maxWidth: '140px',
                }}
              >
                {columnValues.map(value => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          </th>,
        );
      }
    }

    const totalCell =
      attrIdx === 0 && rowTotals ? (
        <th
          key="total"
          className="pvtTotalLabel"
          rowSpan={colAttrs.length + Math.min(rowAttrs.length, 1)}
          role="columnheader button"
          onClick={this.clickHeaderHandler(
            pivotData,
            [],
            this.props.cols,
            attrIdx,
            this.props.tableOptions.clickColumnHeaderCallback,
            false,
            true,
          )}
        >
          {t('Total (%(aggregatorName)s)', {
            aggregatorName: t(this.props.aggregatorName),
          })}
        </th>
      ) : null;

    const cells = [spaceCell, attrNameCell, ...attrValueCells, totalCell];
    return <tr key={`colAttr-${attrIdx}`}>{cells}</tr>;
  }

  renderRowHeaderRow(pivotSettings) {
    // Render just the attribute names of the rows (the actual attribute values
    // will show up in the individual rows).

    const {
      rowAttrs,
      colAttrs,
      rowKeys,
      arrowCollapsed,
      arrowExpanded,
      rowSubtotalDisplay,
      maxRowVisible,
      pivotData,
      namesMapping,
    } = pivotSettings;
    return (
      <tr key="rowHdr">
        {rowAttrs.map((r, i) => {
          // Only show toggle arrow if this attribute level is in the selected subtotal levels
          const subtotalLevels = rowSubtotalDisplay.levels || [];
          const needLabelToggle =
            rowSubtotalDisplay.enabled &&
            i !== rowAttrs.length - 1 &&
            (subtotalLevels.length === 0 || subtotalLevels.includes(i));
          let arrowClickHandle = null;
          let subArrow = null;
          if (needLabelToggle) {
            arrowClickHandle =
              i + 1 < maxRowVisible
                ? this.collapseAttr(true, i, rowKeys)
                : this.expandAttr(true, i, rowKeys);
            subArrow = i + 1 < maxRowVisible ? arrowExpanded : arrowCollapsed;
          }
          return (
            <th className="pvtAxisLabel" key={`rowAttr-${i}`}>
              {displayHeaderCell(
                needLabelToggle,
                subArrow,
                arrowClickHandle,
                r,
                namesMapping,
              )}
            </th>
          );
        })}
        <th
          className="pvtTotalLabel"
          key="padding"
          role="columnheader button"
          onClick={this.clickHeaderHandler(
            pivotData,
            [],
            this.props.rows,
            0,
            this.props.tableOptions.clickRowHeaderCallback,
            false,
            true,
          )}
        >
          {colAttrs.length === 0
            ? t('Total (%(aggregatorName)s)', {
                aggregatorName: t(this.props.aggregatorName),
              })
            : null}
        </th>
      </tr>
    );
  }

  renderTableRow(rowKey, rowIdx, pivotSettings) {
    // Render a single row in the pivot table.

    /* eslint-disable no-unused-vars */
    const {
      rowAttrs,
      colAttrs,
      colKeys,
      rowAttrSpans,
      visibleColKeys,
      pivotData,
      rowTotals,
      rowSubtotalDisplay,
      arrowExpanded,
      arrowCollapsed,
      cellCallbacks,
      namesMapping,
    } = pivotSettings;
    /* eslint-enable no-unused-vars */

    const {
      highlightHeaderCellsOnHover,
      omittedHighlightHeaderGroups = [],
      highlightedHeaderCells,
      cellColorFormatters,
      dateFormatters,
      showCumulativeColumns, // Get showCumulativeColumns from tableOptions
    } = this.props.tableOptions;
    const flatRowKey = flatKey(rowKey);

    const colIncrSpan = colAttrs.length !== 0 ? 1 : 0;
    const attrValueCells = rowKey.map((r, i) => {
      let handleContextMenu;
      let valueCellClassName = 'pvtRowLabel';
      if (!omittedHighlightHeaderGroups.includes(rowAttrs[i])) {
        if (highlightHeaderCellsOnHover) {
          valueCellClassName += ' hoverable';
        }
        handleContextMenu = e =>
          this.props.onContextMenu(e, undefined, rowKey, {
            [rowAttrs[i]]: r,
          });
      }
      if (
        highlightedHeaderCells &&
        Array.isArray(highlightedHeaderCells[rowAttrs[i]]) &&
        highlightedHeaderCells[rowAttrs[i]].includes(r)
      ) {
        valueCellClassName += ' active';
      }
      const rowSpan = rowAttrSpans[rowIdx][i];
      if (rowSpan > 0) {
        const flatRowKey = flatKey(rowKey.slice(0, i + 1));
        const colSpan = 1 + (i === rowAttrs.length - 1 ? colIncrSpan : 0);
        const subtotalLevels = rowSubtotalDisplay.levels || [];
        const needRowToggle =
          rowSubtotalDisplay.enabled &&
          i !== rowAttrs.length - 1 &&
          (subtotalLevels.length === 0 || subtotalLevels.includes(i));
        const onArrowClick = needRowToggle
          ? this.toggleRowKey(flatRowKey)
          : null;

        const headerCellFormattedValue =
          dateFormatters && dateFormatters[rowAttrs[i]]
            ? dateFormatters[rowAttrs[i]](r)
            : r;
        return (
          <th
            key={`rowKeyLabel-${i}`}
            className={valueCellClassName}
            rowSpan={rowSpan}
            colSpan={colSpan}
            role="columnheader button"
            onClick={this.clickHeaderHandler(
              pivotData,
              rowKey,
              this.props.rows,
              i,
              this.props.tableOptions.clickRowHeaderCallback,
            )}
            onContextMenu={handleContextMenu}
          >
            {displayHeaderCell(
              needRowToggle,
              this.state.collapsedRows[flatRowKey]
                ? arrowCollapsed
                : arrowExpanded,
              onArrowClick,
              headerCellFormattedValue,
              namesMapping,
            )}
          </th>
        );
      }
      return null;
    });

    // Render subtotal cells for numeric row columns if configured
    const subtotalDisplayColumns = rowSubtotalDisplay.displayColumns || [];
    const isSubtotalRow = rowKey.length < rowAttrs.length;

    const attrValuePaddingCells = [];
    if (isSubtotalRow) {
      for (let i = rowKey.length; i < rowAttrs.length; i += 1) {
        const shouldDisplayValue = subtotalDisplayColumns.includes(i);
        const isLastRowAttr = i === rowAttrs.length - 1;
        const extraColSpan = isLastRowAttr ? colIncrSpan : 0;

        if (shouldDisplayValue) {
          // Calculate aggregated value for this numeric column
          const colName = rowAttrs[i];

          // We need to get unique records based on all attributes up to and including this one
          // This prevents double-counting when the same row appears multiple times (e.g., for different months)
          const seenRecords = new Set();
          let sum = 0;

          this.props.data.forEach(record => {
            // Check if this record matches the current rowKey
            let matches = true;
            for (let j = 0; j < rowKey.length; j += 1) {
              if (record[rowAttrs[j]] !== rowKey[j]) {
                matches = false;
                break;
              }
            }

            if (matches) {
              // Create a unique key for this record based on all row attributes up to column i
              const recordKey = rowAttrs
                .slice(0, i + 1)
                .map(attr => record[attr])
                .join('|');

              // Only count each unique record once
              if (!seenRecords.has(recordKey)) {
                seenRecords.add(recordKey);
                const val = parseFloat(record[colName]);
                if (!Number.isNaN(val)) {
                  sum += val;
                }
              }
            }
          });

          attrValuePaddingCells.push(
            <th
              className="pvtRowLabel pvtSubtotalNumeric"
              key={`rowKeyBuffer-${i}`}
              colSpan={1 + extraColSpan}
              rowSpan={1}
              role="columnheader"
              style={{ fontWeight: 'bold', textAlign: 'left' }}
            >
              {sum.toLocaleString('en-US', {
                maximumFractionDigits: 2,
                minimumFractionDigits: 0,
              })}
            </th>,
          );
        } else {
          // Render an empty cell to maintain alignment for non-selected columns
          attrValuePaddingCells.push(
            <th
              className="pvtRowLabel"
              key={`rowKeyBuffer-${i}`}
              colSpan={1 + extraColSpan}
              rowSpan={1}
              aria-hidden="true" // Fix jsx-a11y/control-has-associated-label
            />,
          );
        }
      }
    }

    const rowClickHandlers = cellCallbacks[flatRowKey] || {};
    const metrics = this.getMetrics(colKeys, colAttrs);
    const valueCells = [];

    // Build value cells with interspersed cumulative cells
    for (let i = 0; i < visibleColKeys.length; i += 1) {
      const colKey = visibleColKeys[i];
      const flatColKey = flatKey(colKey);
      const agg = pivotData.getAggregator(rowKey, colKey);
      const aggValue = agg.value();

      const keys = [...rowKey, ...colKey];
      let backgroundColor;
      if (cellColorFormatters) {
        Object.values(cellColorFormatters).forEach(cellColorFormatter => {
          if (Array.isArray(cellColorFormatter)) {
            keys.forEach(key => {
              if (backgroundColor) {
                return;
              }
              cellColorFormatter
                .filter(formatter => formatter.column === key)
                .forEach(formatter => {
                  const formatterResult = formatter.getColorFromValue(aggValue);
                  if (formatterResult) {
                    backgroundColor = formatterResult;
                  }
                });
            });
          }
        });
      }

      const style = agg.isSubtotal
        ? { fontWeight: 'bold' }
        : { backgroundColor };

      valueCells.push(
        <td
          role="gridcell"
          className="pvtVal"
          key={`pvtVal-${flatColKey}`}
          onClick={rowClickHandlers[flatColKey]}
          onContextMenu={e => this.props.onContextMenu(e, colKey, rowKey)}
          style={style}
        >
          {agg.format(aggValue)}
        </td>,
      );

      // Check if we should add a cumulative cell after this column
      if (metrics.length > 0 && i + 1 < visibleColKeys.length) {
        const currentMetric = colKey[0];
        const nextColKey = visibleColKeys[i + 1];
        const nextMetric = nextColKey[0];

        // If the next column is a different metric, insert cumulative cell here
        if (showCumulativeColumns && currentMetric !== nextMetric) {
          const columnValues = this.extractColumnValues(
            colKeys,
            colAttrs,
            currentMetric,
          );

          if (columnValues.length > 0) {
            const cumulativeKey = `cumulative_${currentMetric}`;
            const selectedValue =
              this.state.cumulativeSelections[cumulativeKey] ||
              columnValues[columnValues.length - 1];

            const cumulativeSum = this.calculateCumulative(
              rowKey,
              currentMetric,
              selectedValue,
              columnValues,
              pivotData,
              colAttrs,
            );

            // Use the aggregator's format function for consistent formatting
            const dummyColKey = [currentMetric, columnValues[0]];
            const dummyAgg = pivotData.getAggregator(rowKey, dummyColKey);

            // Check if this is a subtotal row
            const isSubtotalRowForCumulative = rowKey.length < rowAttrs.length;

            // Format the cumulative sum - handle large numbers properly
            let formattedValue;
            try {
              // Try to use the aggregator's formatter
              formattedValue = dummyAgg.format(cumulativeSum);
              // If result contains scientific notation, format manually
              if (
                formattedValue.includes('e+') ||
                formattedValue.includes('e-')
              ) {
                formattedValue = cumulativeSum.toLocaleString('en-US', {
                  maximumFractionDigits: 2,
                  minimumFractionDigits: 0,
                });
              }
            } catch (e) {
              formattedValue = cumulativeSum.toLocaleString('en-US', {
                maximumFractionDigits: 2,
                minimumFractionDigits: 0,
              });
            }

            valueCells.push(
              <td
                role="gridcell"
                className="pvtVal pvtCumulative"
                key={`cumulativeCell-${currentMetric}`}
                style={{
                  /* eslint-disable-next-line theme-colors/no-literal-colors */
                  backgroundColor: '#f8f8f8',
                  fontWeight: isSubtotalRowForCumulative ? 'bold' : 'normal',
                }}
              >
                {formattedValue}
              </td>,
            );
          }
        }
      }
    }

    // Add cumulative cell for the last metric
    if (
      showCumulativeColumns &&
      metrics.length > 0 &&
      visibleColKeys.length > 0
    ) {
      const lastColKey = visibleColKeys[visibleColKeys.length - 1];
      const lastMetric = lastColKey[0];
      const columnValues = this.extractColumnValues(
        colKeys,
        colAttrs,
        lastMetric,
      );

      if (columnValues.length > 0) {
        const cumulativeKey = `cumulative_${lastMetric}`;
        const selectedValue =
          this.state.cumulativeSelections[cumulativeKey] ||
          columnValues[columnValues.length - 1];

        const cumulativeSum = this.calculateCumulative(
          rowKey,
          lastMetric,
          selectedValue,
          columnValues,
          pivotData,
          colAttrs,
        );

        // Use the aggregator's format function for consistent formatting
        const dummyColKey = [lastMetric, columnValues[0]];
        const dummyAgg = pivotData.getAggregator(rowKey, dummyColKey);

        // Check if this is a subtotal row
        const isSubtotalRowForCumulative = rowKey.length < rowAttrs.length;

        // Format the cumulative sum - handle large numbers properly
        let formattedValue;
        try {
          // Try to use the aggregator's formatter
          formattedValue = dummyAgg.format(cumulativeSum);
          // If result contains scientific notation, format manually
          if (formattedValue.includes('e+') || formattedValue.includes('e-')) {
            formattedValue = cumulativeSum.toLocaleString('en-US', {
              maximumFractionDigits: 2,
              minimumFractionDigits: 0,
            });
          }
        } catch (e) {
          formattedValue = cumulativeSum.toLocaleString('en-US', {
            maximumFractionDigits: 2,
            minimumFractionDigits: 0,
          });
        }

        valueCells.push(
          <td
            role="gridcell"
            className="pvtVal pvtCumulative"
            key={`cumulativeCell-${lastMetric}`}
            style={{
              /* eslint-disable-next-line theme-colors/no-literal-colors */
              backgroundColor: '#f8f8f8',
              fontWeight: isSubtotalRowForCumulative ? 'bold' : 'normal',
            }}
          >
            {formattedValue}
          </td>,
        );
      }
    }

    // Handle single column attribute case (no metrics)
    if (
      showCumulativeColumns &&
      colAttrs.length === 1 &&
      visibleColKeys.length > 0
    ) {
      const columnValues = this.extractColumnValues(colKeys, colAttrs);

      if (columnValues.length > 0) {
        const cumulativeKey = 'cumulative';
        const selectedValue =
          this.state.cumulativeSelections[cumulativeKey] ||
          columnValues[columnValues.length - 1];

        const cumulativeSum = this.calculateCumulative(
          rowKey,
          null,
          selectedValue,
          columnValues,
          pivotData,
          colAttrs,
        );

        // Use the aggregator's format function for consistent formatting
        const dummyAgg = pivotData.getAggregator(rowKey, [columnValues[0]]);

        // Check if this is a subtotal row
        const isSubtotalRowForCumulative = rowKey.length < rowAttrs.length;

        // Format the cumulative sum - handle large numbers properly
        let formattedValue;
        try {
          // Try to use the aggregator's formatter
          formattedValue = dummyAgg.format(cumulativeSum);
          // If result contains scientific notation, format manually
          if (formattedValue.includes('e+') || formattedValue.includes('e-')) {
            formattedValue = cumulativeSum.toLocaleString('en-US', {
              maximumFractionDigits: 2,
              minimumFractionDigits: 0,
            });
          }
        } catch (e) {
          formattedValue = cumulativeSum.toLocaleString('en-US', {
            maximumFractionDigits: 2,
            minimumFractionDigits: 0,
          });
        }

        valueCells.push(
          <td
            role="gridcell"
            className="pvtVal pvtCumulative"
            key="cumulativeCell"
            style={{
              /* eslint-disable-next-line theme-colors/no-literal-colors */
              backgroundColor: '#f8f8f8',
              fontWeight: isSubtotalRowForCumulative ? 'bold' : 'normal',
            }}
          >
            {formattedValue}
          </td>,
        );
      }
    }

    let totalCell = null;
    if (rowTotals) {
      const agg = pivotData.getAggregator(rowKey, []);
      const aggValue = agg.value();
      totalCell = (
        <td
          role="gridcell"
          key="total"
          className="pvtTotal"
          onClick={this.clickHeaderHandler(
            pivotData,
            rowKey,
            this.props.rows,
            rowAttrs.length - 1, // Fix: Use rowAttrs.length - 1 for attrIdx
            this.props.tableOptions.clickRowHeaderCallback,
            false,
            true,
          )}
          onContextMenu={e => this.props.onContextMenu(e, undefined, rowKey)}
        >
          {agg.format(aggValue)}
        </td>
      );
    }

    const rowCells = [
      ...attrValueCells,
      ...attrValuePaddingCells,
      ...valueCells,
      totalCell,
    ];

    return <tr key={`keyRow-${flatRowKey}`}>{rowCells}</tr>;
  }

  renderTotalsRow(pivotSettings) {
    // Render the final totals rows that has the totals for all the columns.

    /* eslint-disable no-unused-vars */
    const {
      rowAttrs,
      colAttrs,
      colKeys,
      visibleColKeys,
      rowTotals,
      pivotData,
      colTotalCallbacks,
      grandTotalCallback,
      rowSubtotalDisplay,
    } = pivotSettings;
    /* eslint-enable no-unused-vars */

    const colIncrSpan = colAttrs.length !== 0 ? 1 : 0; // Defined colIncrSpan
    const showCumulativeColumns =
      this.props.tableOptions?.showCumulativeColumns === true;

    const totalLabelCells = [];
    if (rowTotals) {
      // Determine which columns are actual row attributes vs. numeric data columns
      const numRowAttrs = rowAttrs.length;
      const subtotalDisplayColumns = rowSubtotalDisplay.displayColumns || [];

      for (let i = 0; i < numRowAttrs; i += 1) {
        const isLastRowAttr = i === numRowAttrs - 1;
        const extraColSpan = isLastRowAttr ? colIncrSpan : 0;
        const shouldDisplayValue = subtotalDisplayColumns.includes(i);

        if (shouldDisplayValue) {
          const colName = rowAttrs[i];
          let sum = 0;
          this.props.data.forEach(record => {
            const val = parseFloat(record[colName]);
            if (!Number.isNaN(val)) {
              sum += val;
            }
          });

          totalLabelCells.push(
            <th
              className="pvtTotalLabel pvtSubtotalNumeric"
              key={`totalLabel-${i}`}
              colSpan={1 + extraColSpan}
              rowSpan={1}
              role="columnheader"
              style={{ fontWeight: 'bold', textAlign: 'left' }}
            >
              {sum.toLocaleString('en-US', {
                maximumFractionDigits: 2,
                minimumFractionDigits: 0,
              })}
            </th>,
          );
        } else {
          // Render an empty cell for non-selected row attributes
          totalLabelCells.push(
            <th
              className="pvtTotalLabel"
              key={`totalLabel-${i}`}
              colSpan={1 + extraColSpan}
              rowSpan={1}
              aria-hidden="true" // Fix jsx-a11y/control-has-associated-label
            />,
          );
        }
      }
    } else {
      // If rowTotals is false, still render an empty cell for rowAttrs alignment
      for (let i = 0; i < rowAttrs.length; i += 1) {
        const isLastRowAttr = i === rowAttrs.length - 1;
        const extraColSpan = isLastRowAttr ? colIncrSpan : 0;
        totalLabelCells.push(
          <th
            className="pvtTotalLabel"
            key={`totalLabel-${i}`}
            colSpan={1 + extraColSpan}
            rowSpan={1}
            aria-hidden="true" // Fix jsx-a11y/control-has-associated-label
          />,
        );
      }
    }

    const metrics = this.getMetrics(colKeys, colAttrs);
    const totalValueCells = [];

    // Build total value cells with interspersed cumulative totals
    for (let i = 0; i < visibleColKeys.length; i += 1) {
      const colKey = visibleColKeys[i];
      const flatColKey = flatKey(colKey);
      const agg = pivotData.getAggregator([], colKey);
      const aggValue = agg.value();

      totalValueCells.push(
        <td
          role="gridcell"
          className="pvtTotal pvtRowTotal"
          key={`total-${flatColKey}`}
          onClick={colTotalCallbacks[flatColKey]}
          onContextMenu={e => this.props.onContextMenu(e, colKey, undefined)}
          style={{ padding: '5px' }}
        >
          {agg.format(aggValue)}
        </td>,
      );

      // Check if we should add a cumulative total cell after this column
      if (metrics.length > 0 && i + 1 < visibleColKeys.length) {
        const currentMetric = colKey[0];
        const nextColKey = visibleColKeys[i + 1];
        const nextMetric = nextColKey[0];

        // If the next column is a different metric, insert cumulative total here
        if (showCumulativeColumns && currentMetric !== nextMetric) {
          const columnValues = this.extractColumnValues(
            colKeys,
            colAttrs,
            currentMetric,
          );

          if (columnValues.length > 0) {
            const cumulativeKey = `cumulative_${currentMetric}`;
            const selectedValue =
              this.state.cumulativeSelections[cumulativeKey] ||
              columnValues[columnValues.length - 1];

            const cumulativeSum = this.calculateCumulative(
              [], // Empty rowKey for totals
              currentMetric,
              selectedValue,
              columnValues,
              pivotData,
              colAttrs,
            );

            // Use the aggregator's format function for consistent formatting
            const dummyColKey = [currentMetric, columnValues[0]];
            const dummyAgg = pivotData.getAggregator([], dummyColKey);

            // Format the cumulative sum - handle large numbers properly
            let formattedValue;
            try {
              // Try to use the aggregator's formatter
              formattedValue = dummyAgg.format(cumulativeSum);
              // If result contains scientific notation, format manually
              if (
                formattedValue.includes('e+') ||
                formattedValue.includes('e-')
              ) {
                formattedValue = cumulativeSum.toLocaleString('en-US', {
                  maximumFractionDigits: 2,
                  minimumFractionDigits: 0,
                });
              }
            } catch (e) {
              formattedValue = cumulativeSum.toLocaleString('en-US', {
                maximumFractionDigits: 2,
                minimumFractionDigits: 0,
              });
            }

            totalValueCells.push(
              <td
                role="gridcell"
                className="pvtTotal pvtRowTotal pvtCumulativeTotal"
                key={`cumulativeTotal-${currentMetric}`}
                style={{
                  /* eslint-disable-next-line theme-colors/no-literal-colors */
                  backgroundColor: '#f8f8f8',
                  fontWeight: 'bold',
                  padding: '5px',
                  minWidth: '150px',
                }}
              >
                {formattedValue}
              </td>,
            );
          }
        }
      }
    }

    // Add cumulative total cell for the last metric
    if (
      showCumulativeColumns &&
      metrics.length > 0 &&
      visibleColKeys.length > 0
    ) {
      const lastColKey = visibleColKeys[visibleColKeys.length - 1];
      const lastMetric = lastColKey[0];
      const columnValues = this.extractColumnValues(
        colKeys,
        colAttrs,
        lastMetric,
      );

      if (columnValues.length > 0) {
        const cumulativeKey = `cumulative_${lastMetric}`;
        const selectedValue =
          this.state.cumulativeSelections[cumulativeKey] ||
          columnValues[columnValues.length - 1];

        const cumulativeSum = this.calculateCumulative(
          [], // Empty rowKey for totals
          null,
          selectedValue,
          columnValues,
          pivotData,
          colAttrs,
        );

        // Use the aggregator's format function for consistent formatting
        const dummyColKey = [lastMetric, columnValues[0]];
        const dummyAgg = pivotData.getAggregator([], dummyColKey);

        // Format the cumulative sum - handle large numbers properly
        let formattedValue;
        try {
          // Try to use the aggregator's formatter
          formattedValue = dummyAgg.format(cumulativeSum);
          // If result contains scientific notation, format manually
          if (formattedValue.includes('e+') || formattedValue.includes('e-')) {
            formattedValue = cumulativeSum.toLocaleString('en-US', {
              maximumFractionDigits: 2,
              minimumFractionDigits: 0,
            });
          }
        } catch (e) {
          formattedValue = cumulativeSum.toLocaleString('en-US', {
            maximumFractionDigits: 2,
            minimumFractionDigits: 0,
          });
        }

        totalValueCells.push(
          <td
            role="gridcell"
            className="pvtTotal pvtRowTotal pvtCumulativeTotal"
            key="cumulativeTotal"
            style={{
              /* eslint-disable-next-line theme-colors/no-literal-colors */
              backgroundColor: '#f8f8f8',
              fontWeight: 'bold',
              padding: '5px',
              minWidth: '150px',
            }}
          >
            {formattedValue}
          </td>,
        );
      }
    }

    let grandTotalCell = null;
    if (rowTotals) {
      const agg = pivotData.getAggregator([], []);
      const aggValue = agg.value();
      grandTotalCell = (
        <td
          role="gridcell"
          key="total"
          className="pvtGrandTotal pvtRowTotal"
          onClick={grandTotalCallback}
          onContextMenu={e => this.props.onContextMenu(e, undefined, undefined)}
        >
          {agg.format(aggValue)}
        </td>
      );
    }

    const totalCells = [...totalLabelCells, ...totalValueCells, grandTotalCell];

    return (
      <tr key="total" className="pvtRowTotals">
        {totalCells}
      </tr>
    );
  }

  visibleKeys(keys, collapsed, numAttrs, subtotalDisplay) {
    return keys.filter(
      key =>
        // Is the key hidden by one of its parents?
        !key.some((k, j) => collapsed[flatKey(key.slice(0, j))]) &&
        // Leaf key.
        (key.length === numAttrs ||
          // Children hidden. Must show total.
          flatKey(key) in collapsed ||
          // Don't hide totals.
          !subtotalDisplay.hideOnExpand),
    );
  }

  isDashboardEditMode() {
    return document.contains(document.querySelector('.dashboard--editing'));
  }

  render() {
    if (this.cachedProps !== this.props) {
      this.cachedProps = this.props;
      this.cachedBasePivotSettings = this.getBasePivotSettings();
    }
    const {
      colAttrs,
      rowAttrs,
      rowKeys,
      colKeys,
      colTotals,
      rowSubtotalDisplay,
      colSubtotalDisplay,
    } = this.cachedBasePivotSettings;

    // Extract showCumulativeColumns prop
    // const tableOptions = this.props.tableOptions || {}; // Removed as it's not used here
    // const showCumulativeColumns = tableOptions.showCumulativeColumns === true; // Removed as it's not used here

    // Need to account for exclusions to compute the effective row
    // and column keys.
    const visibleRowKeys = this.visibleKeys(
      rowKeys,
      this.state.collapsedRows,
      rowAttrs.length,
      rowSubtotalDisplay,
    );
    const visibleColKeys = this.visibleKeys(
      colKeys,
      this.state.collapsedCols,
      colAttrs.length,
      colSubtotalDisplay,
    );

    const pivotSettings = {
      visibleRowKeys,
      maxRowVisible: Math.max(...visibleRowKeys.map(k => k.length)),
      visibleColKeys,
      maxColVisible: Math.max(...visibleColKeys.map(k => k.length)),
      rowAttrSpans: this.calcAttrSpans(visibleRowKeys, rowAttrs.length),
      colAttrSpans: this.calcAttrSpans(visibleColKeys, colAttrs.length),
      ...this.cachedBasePivotSettings,
    };

    return (
      <Styles isDashboardEditMode={this.isDashboardEditMode()}>
        <table className="pvtTable" role="grid">
          <thead>
            {colAttrs.map((c, j) =>
              this.renderColHeaderRow(c, j, pivotSettings),
            )}
            {rowAttrs.length !== 0 && this.renderRowHeaderRow(pivotSettings)}
          </thead>
          <tbody>
            {visibleRowKeys.map((r, i) =>
              this.renderTableRow(r, i, pivotSettings),
            )}
            {colTotals && this.renderTotalsRow(pivotSettings)}
          </tbody>
        </table>
      </Styles>
    );
  }
}

TableRenderer.propTypes = {
  ...PivotData.propTypes,
  tableOptions: PropTypes.object,
  onContextMenu: PropTypes.func,
};
TableRenderer.defaultProps = { ...PivotData.defaultProps, tableOptions: {} };
