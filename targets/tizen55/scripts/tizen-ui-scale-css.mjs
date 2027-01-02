// Samsung-only compile step. Express design pixel lengths in root-relative
// units so UI size changes reflow normal layout, not a cropped transform.
// CSS viewport units, percentages and media surfaces remain viewport-based.
export function tizenUiScaleCss(){
  return {postcssPlugin:'tizen-ui-scale',OnceExit(root){
    root.walkDecls(decl=>{
      // Do not touch quoted font content, data URLs, or embedded artwork.
      decl.value=decl.value.replace(/(?:url\((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^)])*\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(-?(?:\d*\.)?\d+)px\b/gi,(whole,px)=>{
        if(px===undefined)return whole;
        return Number(px)/16+'rem';
      });
    });
  }};
}
