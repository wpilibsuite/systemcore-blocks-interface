// Copyright (c) FIRST and other WPILib contributors.

import * as Blockly from 'blockly/core';
export const getCategory = () => ({
    kind: 'category',
    name: Blockly.Msg['MRC_CATEGORY_TEXT'],
    categorystyle: 'text_category',
    contents: [
        {
            kind: 'block',
            type: 'text',
        },
        {
            kind: 'block',
            type: 'text_join',
        },
        {
            kind: 'block',
            type: 'text_append',
            inputs: {
                TEXT: {
                    shadow: {
                        type: 'text',
                        fields: {
                            TEXT: '',
                        },
                    },
                },
            },
        },
        {
            kind: 'block',
            type: 'mrc_text_format_number',
            inputs: {
                NUMBER: {
                    shadow: {
                        type: 'math_number',
                        fields: {
                            NUM: 3.14159,
                        },
                    },
                },
            },
        },
        {
            kind: 'block',
            type: 'text_length',
            inputs: {
                VALUE: {
                    shadow: {
                        type: 'text',
                        fields: {
                            TEXT: 'abc',
                        },
                    },
                },
            },
        },
        {
            kind: 'block',
            type: 'text_isEmpty',
            inputs: {
                VALUE: {
                    shadow: {
                        type: 'text',
                        fields: {
                            TEXT: '',
                        },
                    },
                },
            },
        },
        {
            kind: 'block',
            type: 'text_indexOf',
            inputs: {
              VALUE: {
                block: {
                  type: 'variables_get',
                  fields: {
                    VAR: {
                      name: 'my_text',
                    },
                  },
                },
              },
              FIND: {
                shadow: {
                  type: 'text',
                  fields: {
                    TEXT: 'abc',
                  },
                },
              },
            },
          },
          {
            kind: 'block',
            type: 'text_charAt',
            inputs: {
              VALUE: {
                block: {
                  type: 'variables_get',
                  fields: {
                    VAR: {
                      name: 'my_text',
                    },
                  },
                },
              },
            },
          },
          {
            kind: 'block',
            type: 'text_getSubstring',
            inputs: {
              STRING: {
                block: {
                  type: 'variables_get',
                  fields: {
                    VAR: {
                      name: 'my_text',
                    },
                  },
                },
              },
            },
          },
        {
            kind: 'block',
            type: 'text_changeCase',
            inputs: {
                TEXT: {
                    shadow: {
                        type: 'text',
                        fields: {
                            TEXT: 'abc',
                        },
                    },
                },
            },
        },
        {
            kind: 'block',
            type: 'text_trim',
            inputs: {
                TEXT: {
                    shadow: {
                        type: 'text',
                        fields: {
                            TEXT: 'abc',
                        },
                    },
                },
            },
        },
        {
            kind: 'block',
            type: 'text_count',
            inputs: {
                SUB: {
                    shadow: {
                        type: 'text',
                    },
                },
                TEXT: {
                    shadow: {
                        type: 'text',
                    },
                },
            },
        },
        {
            kind: 'block',
            type: 'text_replace',
            inputs: {
                FROM: {
                    shadow: {
                        type: 'text',
                    },
                },
                TO: {
                    shadow: {
                        type: 'text',
                    },
                },
                TEXT: {
                    shadow: {
                        type: 'text',
                    },
                },
            },
        },
        {
            kind: 'block',
            type: 'text_reverse',
            inputs: {
                TEXT: {
                    shadow: {
                        type: 'text',
                    },
                },
            },
        },
        {
            kind: 'block',
            type: 'text_print',
            inputs: {
              TEXT: {
                shadow: {
                  type: 'text',
                  fields: {
                    TEXT: 'abc',
                  },
                },
              },
            },
          },
        {
            kind: 'block',
            type: 'mrc_misc_comment',
            fields: {
                COMMENT: Blockly.Msg['COMMENT_DEFAULT_TEXT'],
            },
        },
    ],
});