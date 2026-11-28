import Box from "@mui/material/Box";
import { chipClasses } from "@mui/material/Chip";
import { styled, css, alpha } from "@mui/material/styles";

import Link from "@/components/AppLink";
import { pxToRem } from "@/utils/styleUtils";

// Shared by the video title (h1) and the "Session Details" heading (h2) so the two stay visually consistent.
const HEADING_FONT_SIZE = pxToRem(20);

export const StyledTitleSection = styled(Box, {
  name: "StyledTitleSection",
})(
  ({ theme }) => css`
    align-items: flex-start;
    display: flex;
    justify-content: space-between;
    padding-top: ${theme.spacing(2)};
    width: 100%;

    min-width: 0;

    // Target the rendered element (Typography component="h1"), not the variant name, or the rule never applies.
    h1 {
      font-size: ${HEADING_FONT_SIZE};
      overflow-wrap: anywhere;
      font-weight: 700;
      line-height: 1.3;
      text-transform: capitalize;
    }
  `
);

export const StyledDetailSection = styled(Box, {
  name: "StyledDetailSection",
})(
  ({ theme }) => css`
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: ${theme.spacing(0.5)} ${theme.spacing(1)};
    padding-top: ${theme.spacing(1)};
    width: 100%;

    &::after {
      display: none;
    }

    h6,
    p,
    time {
      font-size: ${pxToRem(14)};
      overflow-wrap: anywhere;
      font-style: normal;
      font-weight: 500;
      line-height: normal;
      text-transform: capitalize;
    }

    time::before {
      content: "·";
      margin-right: ${theme.spacing(1)};
      opacity: 0.6;
    }
  `
);

export const PresenterLink = styled(Link, {
  name: "PresenterLink",
})`
  color: inherit;
  text-decoration: none;

  &:hover,
  &:focus-visible {
    text-decoration: underline;
  }
`;

export const StyledNotesSection = styled(Box, {
  name: "StyledNotesSection",
})(
  ({ theme }) => css`
    padding-top: ${theme.spacing(2)};
    width: 100%;

    h2 {
      font-size: ${HEADING_FONT_SIZE};
      font-style: normal;
      font-weight: 400;
      line-height: normal;
      text-transform: capitalize;
    }

    .description {
      background: ${alpha(theme.palette.common.white, 0.15)};
      border-radius: ${theme.spacing(1)};
      gap: 10px;
      margin-top: ${theme.spacing(2)};
      padding: 20px;

      p {
        color: ${theme.palette.text.primary};
        font-size: ${pxToRem(12)};
        font-style: normal;
        font-weight: 400;
        line-height: normal;
      }
    }
  `
);

export const TagsContainer = styled(Box, {
  name: "TagsContainer",
})(
  ({ theme }) => css`
    display: flex;
    gap: 5px;
    padding-top: 20px;

    .${chipClasses.root} {
      border-radius: 6px;
      border: 1px solid ${alpha(theme.palette.common.white, 0.3)};
      cursor: pointer;

      &:hover {
        background: ${theme.palette.common.white};
        color: ${alpha(theme.palette.common.black, 0.7)};
      }
    }
  `
);
